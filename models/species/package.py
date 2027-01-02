"""
Packs the chosen model the way SageMaker loads it, tries that very package on
all the test photos, and writes .work/model.tar.gz for Terraform to send.

    uv run python package.py
"""
import hashlib
import json
import shutil
import sys
import tarfile
import time

import numpy as np
import open_clip
import torch
from PIL import Image
from safetensors.torch import save_file
from transformers import CLIPVisionConfig, CLIPVisionModelWithProjection

from compare import OFTEN, RIGHT_WHEN_SURE, share
from encode import MODELS
from facts import HERE, PHOTOS, WORK, park_lists, rows, test_set

MODEL = "bioclip-2.5"
PACKAGE, ARCHIVE = WORK / "package", WORK / "model.tar.gz"


def photo_half() -> dict[str, torch.Tensor]:
    """The part of the model that reads photos, with the names Hugging Face's own library uses. The part that reads words has done its work."""
    eye = open_clip.create_model(f"hf-hub:{MODELS[MODEL]}").visual.state_dict()
    out = {
        "vision_model.embeddings.class_embedding": eye["class_embedding"], "vision_model.embeddings.position_embedding.weight": eye["positional_embedding"],
        "vision_model.embeddings.patch_embedding.weight": eye["conv1.weight"], "visual_projection.weight": eye["proj"].T,
    }
    for side in ("weight", "bias"):
        out[f"vision_model.pre_layrnorm.{side}"] = eye[f"ln_pre.{side}"]
        out[f"vision_model.post_layernorm.{side}"] = eye[f"ln_post.{side}"]
    for layer in range(32):
        old, new = f"transformer.resblocks.{layer}", f"vision_model.encoder.layers.{layer}"
        for side in ("weight", "bias"):
            for part, value in zip("qkv", eye[f"{old}.attn.in_proj_{side}"].chunk(3)):
                out[f"{new}.self_attn.{part}_proj.{side}"] = value
            for theirs, ours in (("attn.out_proj", "self_attn.out_proj"), ("ln_1", "layer_norm1"), ("ln_2", "layer_norm2"), ("mlp.c_fc", "mlp.fc1"), ("mlp.c_proj", "mlp.fc2")):
                out[f"{new}.{ours}.{side}"] = eye[f"{old}.{theirs}.{side}"]
    return {name: value.contiguous().half().clone() for name, value in out.items()}


def same_kind(ids: np.ndarray) -> np.ndarray:
    """A number for each species. Scientific names with one common name share theirs, and so do the varieties of a plant: nobody can tell those apart in a photo."""
    first: dict[str, int] = {}
    joined = list(range(len(ids)))

    def root(i: int) -> int:
        while joined[i] != i:
            i = joined[i]
        return i

    known = {row["species_id"]: row for row in rows("SELECT species_id, scientific_name, common_name, category FROM species")}
    for i, species in enumerate(ids):
        row = known[species]
        called = [f"{row['category']} {row['common_name'] or species}"]
        if "plant" in row["category"]:
            plant = " ".join(row["scientific_name"].split()[:2])
            # A variety goes with its own species only. Names such as "Geranium" would tie it to others.
            called = [plant] if " var. " in row["scientific_name"] or " ssp. " in row["scientific_name"] else [*called, plant]
        for name in called:
            joined[root(i)] = root(first.setdefault(name, i))
    return np.unique([root(i) for i in range(len(ids))], return_inverse=True)[1]


def main() -> None:
    way = json.loads((HERE / "results.json").read_text())["models"][MODEL]["list first"]
    shutil.rmtree(PACKAGE, ignore_errors=True)
    (PACKAGE / "code").mkdir(parents=True)
    shutil.copy(HERE / "server/inference.py", PACKAGE / "code/inference.py")
    config = CLIPVisionConfig(hidden_size=1280, intermediate_size=5120, projection_dim=1024, num_hidden_layers=32, num_attention_heads=16, image_size=224, patch_size=14, hidden_act="gelu", layer_norm_eps=1e-5)
    config.architectures = ["CLIPVisionModelWithProjection"]
    config.save_pretrained(PACKAGE)
    save_file(photo_half(), PACKAGE / "model.safetensors", metadata={"format": "pt"})

    kept = np.load(WORK / f"{MODEL}.npz")
    ids = kept["species"]
    spot = {species: i for i, species in enumerate(ids)}
    kinds = same_kind(ids)
    parks = {}
    for park, species in park_lists().items():
        parks[f"park_{park}"] = np.array([spot[one] for one in species], dtype=np.int32)
        parks[f"lift_{park}"] = np.array([way["weight"] * OFTEN[often] + way["head_start"] for often in species.values()], dtype=np.float16)
    np.savez(PACKAGE / "species.npz", ids=ids, names=kept[way["wording"]], kinds=kinds.astype(np.int32), **parks)
    settings = {"scale": float(kept["scale"]), "sure_from": 1.0}
    (PACKAGE / "settings.json").write_text(json.dumps(settings))

    # From here on, only what is in the package is used, by the code that will run on AWS.
    sys.path.insert(0, str(PACKAGE / "code"))
    from inference import Namer

    namer, photos = Namer(str(PACKAGE), "mps" if torch.backends.mps.is_available() else "cpu"), test_set()
    start = time.time()
    answers = [namer.guess(namer.read(Image.open(PHOTOS / f"{entry['photo']}.jpg")), entry["park"]) for entry in photos]
    print(f"{len(photos)} photos in {time.time() - start:.0f} s")
    kind = lambda species: kinds[spot[species]] if species in spot else None
    first = np.array([kind(answer[0][0]) == kind(entry["species"]) and entry["species"] is not None for entry, answer in zip(photos, answers)])
    three = np.array([entry["species"] is not None and kind(entry["species"]) in [kind(species) for species, _ in answer] for entry, answer in zip(photos, answers)])
    sure = np.array([answer[0][1] for answer in answers])
    tune = np.array([entry["half"] == "tune" for entry in photos])
    order = np.flatnonzero(tune)[np.argsort(-sure[tune])]
    good = np.flatnonzero(np.cumsum(first[order]) / np.arange(1, len(order) + 1) >= RIGHT_WHEN_SURE)
    settings["sure_from"] = round(float(sure[order[good[-1]]]), 4)
    (PACKAGE / "settings.json").write_text(json.dumps(settings))
    test, firm = ~tune, ~tune & (sure >= settings["sure_from"])
    known = test & np.array([entry["species"] is not None for entry in photos])
    result = {"measured_on": int(test.sum()), "first_guess": share(first[test]), "in_first_three": share(three[test]), "how_often_sure": share(firm[test]), "right_when_sure": share(first[firm]), "sure_from": settings["sure_from"], "known_species": {"first_guess": share(first[known]), "in_first_three": share(three[known])}}
    print(json.dumps(result))

    with tarfile.open(ARCHIVE, "w:gz", compresslevel=1) as archive:
        for file in sorted(PACKAGE.rglob("*")):
            if file.is_file() and "__pycache__" not in file.parts:
                archive.add(file, file.relative_to(PACKAGE))
    # Terraform goes by this, so a plan works on a computer that has no archive.
    result["archive_sha256"] = hashlib.file_digest(ARCHIVE.open("rb"), "sha256").hexdigest()
    (HERE / "package.json").write_text(json.dumps({"model": MODELS[MODEL], **result}, indent=2) + "\n")
    print(f"{ARCHIVE.stat().st_size / 1e9:.2f} GB")


if __name__ == "__main__":
    main()
