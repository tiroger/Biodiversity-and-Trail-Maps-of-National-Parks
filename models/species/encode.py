"""
Turns the species' names and the test photos into numbers with one model, and
keeps them in .work. Names only have to be read once: on the site, just the
photo goes through the model.

    uv run python encode.py bioclip-2
"""
import sys
import time

import numpy as np
import open_clip
import torch
from PIL import Image

from facts import LISTED, PHOTOS, WORK, rows, test_set

MODELS = {
    "clip": "laion/CLIP-ViT-L-14-laion2B-s32B-b82K",  # Knows a bit of everything. Shows what learning about nature adds.
    "bioclip-2": "imageomics/bioclip-2",
    "bioclip-2.5": "imageomics/bioclip-2.5-vith14",
}
LINEAGE = {
    "mammal": "Animalia Chordata Mammalia", "bird": "Animalia Chordata Aves", "reptile": "Animalia Chordata Reptilia", "amphibian": "Animalia Chordata Amphibia", "fish": "Animalia Chordata Actinopterygii",
    "insect": "Animalia Arthropoda Insecta", "spider_scorpion": "Animalia Arthropoda Arachnida", "crab_lobster_shrimp": "Animalia Arthropoda Malacostraca", "slug_snail": "Animalia Mollusca Gastropoda",
    "vascular_plant": "Plantae Tracheophyta", "fungi": "Fungi",
}


def wordings(row) -> dict[str, str]:
    """The ways to write a species that the models saw while they learned."""
    latin, common = row["scientific_name"], row["common_name"] or row["scientific_name"]
    line = " ".join(part for part in (LINEAGE.get(row["category"]), row["order_name"], row["family_name"], latin) if part)
    return {"common": f"a photo of {common}.", "latin": f"a photo of {latin}.", "both": f"a photo of {latin} with common name {common}.", "lineage": f"a photo of {line} with common name {common}."}


def unit(vectors: torch.Tensor) -> np.ndarray:
    return torch.nn.functional.normalize(vectors.float(), dim=-1).cpu().numpy().astype(np.float16)


@torch.inference_mode()
def main(name: str) -> None:
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    model, _, look = open_clip.create_model_and_transforms(f"hf-hub:{MODELS[name]}")
    read = open_clip.get_tokenizer(f"hf-hub:{MODELS[name]}")
    model.eval().to(device)
    species = rows(f"SELECT * FROM species WHERE species_id IN (SELECT species_id FROM park_species WHERE {LISTED}) ORDER BY species_id")
    photos = [entry["photo"] for entry in test_set()]
    out = {"species": np.array([row["species_id"] for row in species]), "photos": np.array(photos), "scale": model.logit_scale.exp().item()}
    start = time.time()
    out["images"] = np.concatenate([
        unit(model.encode_image(torch.stack([look(Image.open(PHOTOS / f"{photo}.jpg").convert("RGB")) for photo in photos[i:i + 32]]).to(device))) for i in range(0, len(photos), 32)
    ])
    print(f"{name}: {len(photos)} photos in {time.time() - start:.0f} s")
    for wording in ("common", "latin", "both", "lineage"):
        texts = [wordings(row)[wording] for row in species]
        out[wording] = np.concatenate([unit(model.encode_text(read(texts[i:i + 512]).to(device))) for i in range(0, len(texts), 512)])
    print(f"{name}: {len(species)} species, written 4 ways, after {time.time() - start:.0f} s")
    np.savez(WORK / f"{name}.npz", **out)


if __name__ == "__main__":
    main(sys.argv[1])
