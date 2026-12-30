"""
Extract a clean RGBA cutout of the shopkeeper from
Photo/Welcoming Indian Grocery Store Checkout.png
using a refined anatomical contour polygon + local edge feathering.
Saves:
  - output/textures/shopkeeper_cutout.png (RGBA)
  - output/textures/shopkeeper_preview.jpg (composited on dark teal to visually verify edges)
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Photo" / "Welcoming Indian Grocery Store Checkout.png"
OUT_RGBA = ROOT / "output" / "textures" / "shopkeeper_cutout.png"
OUT_PREV = ROOT / "output" / "textures" / "shopkeeper_preview.jpg"


def main() -> None:
    im = Image.open(SRC).convert("RGB")
    w, h = im.size
    crop = im.crop((int(w * 0.43), int(h * 0.28), int(w * 0.64), int(h * 0.70)))
    cw, ch = crop.size

    # Tight normalized contour tracing the shopkeeper's hair, ears, shoulders, sleeves, arms, and hands
    # (excludes the red-lid jar at bottom-left and dark scanner edge at bottom-right)
    pts_norm = [
        (0.145, 0.995),  # left arm bottom (clears red-lid jar)
        (0.120, 0.875),
        (0.105, 0.765),
        (0.108, 0.680),
        (0.140, 0.595),
        (0.205, 0.530),  # left outer shoulder
        (0.305, 0.480),
        (0.415, 0.425),
        (0.448, 0.390),  # left neck
        (0.448, 0.340),
        (0.425, 0.300),  # left ear
        (0.425, 0.250),
        (0.432, 0.200),  # left temple
        (0.435, 0.140),  # hair left
        (0.475, 0.102),  # hair top-left
        (0.555, 0.088),  # hair crown
        (0.635, 0.102),
        (0.682, 0.142),  # hair right
        (0.696, 0.205),
        (0.710, 0.258),  # right ear
        (0.702, 0.312),
        (0.682, 0.355),
        (0.692, 0.410),  # right neck
        (0.760, 0.455),
        (0.848, 0.505),  # right shoulder
        (0.925, 0.568),
        (0.965, 0.645),
        (0.975, 0.760),
        (0.955, 0.870),
        (0.925, 0.995),  # right arm bottom
    ]
    pts = [(x * cw, y * ch) for (x, y) in pts_norm]

    mask = Image.new("L", (cw, ch), 0)
    draw = ImageDraw.Draw(mask)
    draw.polygon(pts, fill=255)
    # Softly feather edges so cutout blends naturally into 3D scene
    mask = mask.filter(ImageFilter.GaussianBlur(radius=2.2))

    # Slight extra cleanup on the dark edge band right outside the hair/shoulders
    rgb_arr = np.asarray(crop, dtype=np.float32)
    m_arr = np.asarray(mask, dtype=np.float32)

    # Bottom flat anchor stays crisp
    rgba = np.dstack([np.clip(rgb_arr, 0, 255).astype(np.uint8), np.clip(m_arr, 0, 255).astype(np.uint8)])
    Image.fromarray(rgba, mode="RGBA").save(OUT_RGBA)

    # Preview on neutral teal-grey background
    bg = np.zeros_like(rgb_arr)
    bg[:, :, 0], bg[:, :, 1], bg[:, :, 2] = 48, 86, 98
    alpha = (m_arr / 255.0)[:, :, None]
    comp = np.clip(rgb_arr * alpha + bg * (1.0 - alpha), 0, 255).astype(np.uint8)
    Image.fromarray(comp).save(OUT_PREV, quality=92)
    print(f"Saved {OUT_RGBA} ({cw}x{ch})")


if __name__ == "__main__":
    main()
