"""
Generate high-resolution photo-matched PBR textures for the 3D Indian shopkeeper:
  - output/textures/sk_plaid_shirt.png   (cream/beige cotton plaid matching checkout photo)
  - output/textures/sk_trousers.png      (dark charcoal-navy twill cotton weave)
  - output/textures/sk_skin.png          (warm South Asian skin with subtle natural pore variation)
  - output/textures/sk_leather.png       (rich dark brown shoe leather)
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "output" / "textures"


def make_plaid_shirt(size: int = 512) -> None:
    rng = np.random.default_rng(101)
    # Base warm cream cotton matching the checkout photo shirt
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = 232
    arr[:, :, 1] = 220
    arr[:, :, 2] = 200

    # Fine cotton weave
    yy, xx = np.mgrid[0:size, 0:size]
    weave = np.sin(xx * 1.6) * 2.5 + np.sin(yy * 1.6) * 2.5 + rng.normal(0, 1.8, (size, size))
    arr += weave[:, :, None]

    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img, "RGBA")
    step = 64
    for pos in range(0, size, step):
        # Soft tan main check lines
        draw.rectangle([pos, 0, pos + 4, size], fill=(168, 134, 96, 135))
        draw.rectangle([0, pos, size, pos + 4], fill=(168, 134, 96, 135))
        # Subtle thin secondary hairline
        sub = pos + step // 2
        draw.rectangle([sub, 0, sub + 1, size], fill=(138, 108, 82, 95))
        draw.rectangle([0, sub, size, sub + 1], fill=(138, 108, 82, 95))
    img.convert("RGB").save(TEX_DIR / "sk_plaid_shirt.png")


def make_trousers(size: int = 512) -> None:
    rng = np.random.default_rng(202)
    yy, xx = np.mgrid[0:size, 0:size]
    twill = np.sin((xx + yy) * 1.5) * 3.0 + rng.normal(0, 2.0, (size, size))
    arr = np.zeros((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = 44 + twill
    arr[:, :, 1] = 52 + twill
    arr[:, :, 2] = 66 + twill
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(TEX_DIR / "sk_trousers.png")


def make_skin(size: int = 512) -> None:
    rng = np.random.default_rng(303)
    # Warm Indian skin tone sampled visually from checkout photo
    base = np.array([186.0, 132.0, 96.0], dtype=np.float32)
    n1 = rng.normal(0, 3.2, (size, size, 1))
    # Gentle warm undertone modulation
    yy, xx = np.mgrid[0:size, 0:size]
    mod = (np.sin(xx * 0.04) * np.cos(yy * 0.05))[:, :, None] * 4.0
    arr = base[None, None, :] + n1 + mod
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(TEX_DIR / "sk_skin.png")


def make_leather(size: int = 256) -> None:
    rng = np.random.default_rng(404)
    n = rng.normal(0, 3.5, (size, size, 1))
    base = np.array([58.0, 38.0, 26.0], dtype=np.float32)
    arr = base[None, None, :] + n
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(TEX_DIR / "sk_leather.png")


if __name__ == "__main__":
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    make_plaid_shirt()
    make_trousers()
    make_skin()
    make_leather()
    print("Generated shopkeeper PBR textures in", TEX_DIR)
