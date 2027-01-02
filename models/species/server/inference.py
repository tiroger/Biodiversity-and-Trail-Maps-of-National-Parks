"""
Names what is in a photo. SageMaker's Hugging Face container calls model_fn
once and transform_fn for each photo. Nothing about a photo is kept or logged.

Asked:    {"photo": "<JPEG as base64>", "park": "yell" or null}
Answers:  {"sure": true, "guesses": [{"id": "canis-lupus", "sureness": 0.99}]}
"""
import base64
import io
import json
import os
import time

import numpy as np
import torch
from PIL import Image
from transformers import CLIPVisionModelWithProjection

SIDE = 224
MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
SPREAD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
GUESSES = 3
# A photo from a phone is far smaller once the site has shrunk it. Larger ones are not opened.
Image.MAX_IMAGE_PIXELS = 20_000_000


class Namer:
    def __init__(self, folder: str, device: str = "cpu"):
        self.device = device
        self.eye = CLIPVisionModelWithProjection.from_pretrained(folder, torch_dtype=torch.float32).eval().to(device)
        with np.load(os.path.join(folder, "species.npz")) as kept:
            self.ids, self.names = kept["ids"], kept["names"].astype(np.float32)
            # Parks file one animal under several scientific names. Those share a number here, and count as one.
            self.kinds = kept["kinds"]
            # For each park, where its species stand in the list, and their head start.
            self.parks = {name[5:]: (kept[name], kept[f"lift_{name[5:]}"].astype(np.float32)) for name in kept.files if name.startswith("park_")}
        with open(os.path.join(folder, "settings.json")) as file:
            self.settings = json.load(file)

    def look(self, photo: Image.Image) -> np.ndarray:
        """The photo as the model saw photos while it learned: the middle of it, 224 pixels wide."""
        photo = photo.convert("RGB")
        scale = SIDE / min(photo.size)
        photo = photo.resize((max(SIDE, int(photo.width * scale)), max(SIDE, int(photo.height * scale))), Image.Resampling.BICUBIC)
        left, top = round((photo.width - SIDE) / 2), round((photo.height - SIDE) / 2)
        pixels = np.asarray(photo.crop((left, top, left + SIDE, top + SIDE)), dtype=np.float32) / 255
        return ((pixels - MEAN) / SPREAD).transpose(2, 0, 1)

    @torch.inference_mode()
    def read(self, photo: Image.Image) -> np.ndarray:
        seen = self.eye(pixel_values=torch.from_numpy(self.look(photo))[None].to(self.device)).image_embeds[0]
        return torch.nn.functional.normalize(seen, dim=-1).cpu().numpy()

    def guess(self, seen: np.ndarray, park: str | None) -> list[tuple[str, float]]:
        scores = self.settings["scale"] * (self.names @ seen)
        here = np.zeros(len(scores), dtype=bool)
        if park in self.parks:
            spots, lift = self.parks[park]
            scores[spots] += lift
            here[spots] = True
        shares = np.exp(scores - scores.max())
        shares /= shares.sum()
        together = np.bincount(self.kinds, weights=shares)
        answers = []
        for kind in np.argsort(-together)[:GUESSES]:
            same = np.flatnonzero(self.kinds == kind)
            # Of its scientific names, the one this park uses.
            best = max(same, key=lambda i: (here[i], shares[i]))
            answers.append((str(self.ids[best]), float(together[kind])))
        return answers


def model_fn(folder, context=None):
    return Namer(folder)


def transform_fn(namer, data, content_type="application/json", accept="application/json", context=None):
    start = time.time()
    asked = json.loads(data)
    photo = Image.open(io.BytesIO(base64.b64decode(asked["photo"], validate=True)), formats=["JPEG"])
    guesses = namer.guess(namer.read(photo), asked.get("park"))
    print(json.dumps({"seconds": round(time.time() - start, 2)}), flush=True)
    return json.dumps({"sure": guesses[0][1] >= namer.settings["sure_from"], "guesses": [{"id": species, "sureness": round(sureness, 3)} for species, sureness in guesses]})
