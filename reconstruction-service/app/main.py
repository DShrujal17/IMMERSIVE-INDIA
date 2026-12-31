import shutil
import subprocess
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from app.shop_reconstructor import encode_glb_response

app = FastAPI(
    title="Immersive India Reconstruction Service",
    version="0.1.0",
    description="Headless Blender & Python 3D reconstruction worker for shop and product GLB generation.",
)


@app.get("/health")
def health() -> dict[str, str | bool]:
    blender_path = shutil.which("blender")
    blender_available = False
    if blender_path:
        try:
            result = subprocess.run(
                [blender_path, "--version"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            blender_available = result.returncode == 0
        except OSError:
            blender_available = False

    return {
        "status": "Healthy",
        "blenderAvailable": blender_available,
    }


@app.post("/reconstruct/shop")
async def reconstruct_shop_endpoint(
    shopName: str = Form("Immersive Shop"),
    files: list[UploadFile] = File(...),
) -> dict:
    if not files:
        raise HTTPException(status_code=400, detail="At least one shop image is required.")

    images_bytes = [await f.read() for f in files]
    if any(len(b) == 0 for b in images_bytes):
        raise HTTPException(status_code=400, detail="Uploaded image files must not be empty.")

    return encode_glb_response(shopName, images_bytes)
