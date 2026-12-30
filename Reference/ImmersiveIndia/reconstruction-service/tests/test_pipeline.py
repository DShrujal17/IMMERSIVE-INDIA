"""Automated tests for image_analyzer, scene_builder, Blender generate_shop.py, glb_validator, and FastAPI app."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.glb_validator import GlbValidationError, validate_glb
from app.image_analyzer import (
    CeilingSpec,
    FloorSpec,
    GeminiVisionAnalyzer,
    InconsistencyNote,
    MissingApiKeyError,
    ProductGroupSpec,
    RepeatedObservation,
    RoomSpec,
    SceneObjectSpec,
    SingleImageFixture,
    SingleImageLightOrFan,
    SingleImageObservation,
    SingleImageProductCluster,
    SynthesizedScene,
    WallSpec,
)
from app.main import app
from app.scene_builder import build_glb_from_scene


def _create_dummy_shop_images(directory: Path, count: int = 3) -> list[Path]:
    directory.mkdir(parents=True, exist_ok=True)
    colors = [(220, 120, 80), (90, 160, 210), (140, 190, 110), (200, 180, 90)]
    exts = ["jpg", "png", "webp", "jpeg"]
    paths: list[Path] = []
    for idx in range(count):
        p = directory / f"shop_view_{idx + 1}.{exts[idx % len(exts)]}"
        img = Image.new("RGB", (640, 480), colors[idx % len(colors)])
        img.save(p)
        paths.append(p)
    return paths


def _sample_synthesized_scene() -> SynthesizedScene:
    return SynthesizedScene(
        shop_name_or_type="Lakshmi Kirana & Grocery Mart",
        shop_summary="Bright compact neighborhood grocery store with wall shelving, two central racks, double-door cooler, and wooden billing counter.",
        room=RoomSpec(
            width_m=6.2,
            depth_m=7.4,
            height_m=3.2,
            dimensions_confidence=0.72,
            estimation_basis="Estimated visually from 4-bay shelving spans and standard doorway height.",
            walls=[
                WallSpec(side="back", material="painted_plaster", color_hex="#F3EFE6", secondary_color_hex="#94A3B8", has_entrance=False, entrance_width_m=0.0, entrance_offset_x_m=0.0, has_window=False, source_images=["shop_view_1.jpg"], confidence=0.82),
                WallSpec(side="front", material="painted_plaster", color_hex="#F3EFE6", secondary_color_hex="#1E3A8A", has_entrance=True, entrance_width_m=2.4, entrance_offset_x_m=0.0, has_window=True, source_images=["shop_view_2.png"], confidence=0.78),
                WallSpec(side="left", material="ceramic_tile", color_hex="#F8FAFC", secondary_color_hex="#CBD5E1", has_entrance=False, entrance_width_m=0.0, entrance_offset_x_m=0.0, has_window=False, source_images=["shop_view_1.jpg", "shop_view_3.webp"], confidence=0.8),
                WallSpec(side="right", material="painted_plaster", color_hex="#F3EFE6", secondary_color_hex="#CBD5E1", has_entrance=False, entrance_width_m=0.0, entrance_offset_x_m=0.0, has_window=False, source_images=["shop_view_2.png"], confidence=0.74),
            ],
            floor=FloorSpec(material="ceramic_tiles", color_hex="#E5DFD3", secondary_color_hex="#A8A29E", pattern="tiles", tile_size_m=0.6, source_images=["shop_view_1.jpg"], confidence=0.85),
            ceiling=CeilingSpec(material="painted_plaster", color_hex="#FFFFFF", has_grid_or_beams=True, source_images=["shop_view_1.jpg"], confidence=0.7),
        ),
        objects=[
            SceneObjectSpec(
                id="left_wall_shelves",
                category="wall_shelf",
                name="Left Wall Grocery Shelving",
                description="5-tier cream painted metal wall shelving stocked with snacks and boxes.",
                x_m=-2.75,
                y_m=0.5,
                z_m=0.0,
                rotation_z_deg=90.0,
                width_m=4.6,
                depth_m=0.5,
                height_m=2.2,
                material="painted_metal",
                primary_color_hex="#F1F5F9",
                secondary_color_hex="#1D4ED8",
                accent_color_hex="#EF4444",
                shelf_levels=5,
                has_glass_front=False,
                door_count=0,
                products=[
                    ProductGroupSpec(category="chips_packets", shape="pouch", colors_hex=["#EF4444", "#F59E0B", "#16A34A"], density="dense", approx_count=30),
                    ProductGroupSpec(category="cereal_boxes", shape="box", colors_hex=["#2563EB", "#DC2626"], density="medium", approx_count=18),
                ],
                source_images=["shop_view_1.jpg", "shop_view_3.webp"],
                confidence=0.86,
            ),
            SceneObjectSpec(
                id="back_wall_shelves",
                category="wall_shelf",
                name="Back Wall Staples Shelving",
                description="Back shelving holding oil bottles, jars, and grain packs.",
                x_m=-0.7,
                y_m=3.35,
                z_m=0.0,
                rotation_z_deg=0.0,
                width_m=3.4,
                depth_m=0.5,
                height_m=2.2,
                material="painted_metal",
                primary_color_hex="#F1F5F9",
                secondary_color_hex="#334155",
                accent_color_hex="#F59E0B",
                shelf_levels=5,
                has_glass_front=False,
                door_count=0,
                products=[
                    ProductGroupSpec(category="cooking_oil", shape="bottle", colors_hex=["#F59E0B", "#16A34A"], density="dense", approx_count=20),
                    ProductGroupSpec(category="spice_jars", shape="jar", colors_hex=["#DC2626", "#CA8A04"], density="medium", approx_count=15),
                ],
                source_images=["shop_view_1.jpg"],
                confidence=0.8,
            ),
            SceneObjectSpec(
                id="beverage_cooler",
                category="refrigerator",
                name="Double-Door Beverage Cooler",
                description="Blue and silver illuminated double glass door refrigerator.",
                x_m=2.1,
                y_m=3.15,
                z_m=0.0,
                rotation_z_deg=0.0,
                width_m=1.35,
                depth_m=0.75,
                height_m=2.05,
                material="glass_and_metal",
                primary_color_hex="#1D4ED8",
                secondary_color_hex="#E2E8F0",
                accent_color_hex="#EF4444",
                shelf_levels=5,
                has_glass_front=True,
                door_count=2,
                products=[
                    ProductGroupSpec(category="cold_drinks", shape="bottle", colors_hex=["#DC2626", "#2563EB", "#16A34A"], density="dense", approx_count=32),
                ],
                source_images=["shop_view_2.png"],
                confidence=0.88,
            ),
            SceneObjectSpec(
                id="central_gondola_1",
                category="central_rack",
                name="Center Aisle Gondola Rack",
                description="Double-sided central snack and biscuit gondola rack.",
                x_m=-0.35,
                y_m=0.3,
                z_m=0.0,
                rotation_z_deg=90.0,
                width_m=2.8,
                depth_m=0.85,
                height_m=1.55,
                material="painted_metal",
                primary_color_hex="#E2E8F0",
                secondary_color_hex="#B91C1C",
                accent_color_hex="#F59E0B",
                shelf_levels=4,
                has_glass_front=False,
                door_count=0,
                products=[
                    ProductGroupSpec(category="biscuits", shape="box", colors_hex=["#B91C1C", "#2563EB", "#F59E0B"], density="dense", approx_count=28),
                    ProductGroupSpec(category="snacks", shape="pouch", colors_hex=["#16A34A", "#F97316"], density="dense", approx_count=24),
                ],
                source_images=["shop_view_1.jpg", "shop_view_3.webp"],
                confidence=0.84,
            ),
            SceneObjectSpec(
                id="main_billing_counter",
                category="billing_counter",
                name="Front Right Billing Counter",
                description="Wood laminate checkout desk with glass showcase and POS screen.",
                x_m=1.85,
                y_m=-1.75,
                z_m=0.0,
                rotation_z_deg=270.0,
                width_m=1.8,
                depth_m=0.65,
                height_m=1.0,
                material="laminate_wood",
                primary_color_hex="#B45309",
                secondary_color_hex="#1E293B",
                accent_color_hex="#F59E0B",
                shelf_levels=0,
                has_glass_front=True,
                door_count=0,
                products=[
                    ProductGroupSpec(category="candy_jars", shape="jar", colors_hex=["#EF4444", "#F59E0B"], density="medium", approx_count=5),
                ],
                source_images=["shop_view_2.png"],
                confidence=0.9,
            ),
            SceneObjectSpec(
                id="overhead_led_1",
                category="ceiling_light",
                name="Front Ceiling Tube Light",
                description="Linear white LED batten light.",
                x_m=0.0,
                y_m=-1.4,
                z_m=3.2,
                rotation_z_deg=0.0,
                width_m=1.5,
                depth_m=0.14,
                height_m=0.07,
                material="plastic",
                primary_color_hex="#FFFFFF",
                secondary_color_hex="#CBD5E1",
                accent_color_hex="#FEF08A",
                shelf_levels=0,
                has_glass_front=False,
                door_count=0,
                products=[],
                source_images=["shop_view_1.jpg"],
                confidence=0.8,
            ),
            SceneObjectSpec(
                id="ceiling_fan_1",
                category="ceiling_fan",
                name="Central Ceiling Fan",
                description="White 3-blade ceiling fan above main aisle.",
                x_m=0.0,
                y_m=0.4,
                z_m=3.2,
                rotation_z_deg=0.0,
                width_m=1.2,
                depth_m=1.2,
                height_m=0.38,
                material="painted_metal",
                primary_color_hex="#F8FAFC",
                secondary_color_hex="#94A3B8",
                accent_color_hex="#64748B",
                shelf_levels=0,
                has_glass_front=False,
                door_count=0,
                products=[],
                source_images=["shop_view_1.jpg"],
                confidence=0.76,
            ),
            SceneObjectSpec(
                id="front_signboard",
                category="signboard",
                name="Shop Fascia Signboard",
                description="Blue and amber shop header signboard.",
                x_m=0.0,
                y_m=-3.55,
                z_m=2.65,
                rotation_z_deg=0.0,
                width_m=2.8,
                depth_m=0.12,
                height_m=0.45,
                material="acrylic",
                primary_color_hex="#1E3A8A",
                secondary_color_hex="#0F172A",
                accent_color_hex="#F59E0B",
                shelf_levels=0,
                has_glass_front=False,
                door_count=0,
                products=[],
                source_images=["shop_view_2.png"],
                confidence=0.81,
            ),
        ],
        repeated_observations=[
            RepeatedObservation(
                object_id="left_wall_shelves",
                matched_images=["shop_view_1.jpg", "shop_view_3.webp"],
                reasoning="Same blue-trimmed cream metal shelving visible along the left tiled wall.",
            )
        ],
        inconsistencies=[
            InconsistencyNote(
                description="Shelf tier count appeared as 4 in one wide angle and 5 in close-up.",
                affected_images=["shop_view_1.jpg", "shop_view_3.webp"],
                resolution="Used 5 tiers based on clearer close-up view.",
            )
        ],
        uncertain_details=["Area behind the billing counter is partially occluded."],
    )


def test_missing_api_key_fails_explicitly(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    with pytest.raises(MissingApiKeyError):
        GeminiVisionAnalyzer(api_key="")


def test_image_analyzer_two_stage_pipeline(tmp_path: Path) -> None:
    images = _create_dummy_shop_images(tmp_path / "uploads", count=3)
    out_dir = tmp_path / "gen"

    def fake_generate_content(*, model: str, contents: list, config) -> SimpleNamespace:
        schema = config.response_schema
        if schema is SingleImageObservation:
            return SimpleNamespace(
                parsed=SingleImageObservation(
                    image_name="placeholder.jpg",
                    view_type="wide_interior",
                    camera_orientation_hint="looking toward back wall",
                    walls_summary="Cream painted walls",
                    walls_color_hex="#F3EFE6",
                    walls_material="painted_plaster",
                    floor_summary="Beige ceramic tiles",
                    floor_color_hex="#E5DFD3",
                    floor_material="ceramic_tiles",
                    ceiling_summary="White ceiling with tube lights",
                    ceiling_color_hex="#FFFFFF",
                    ceiling_material="painted_plaster",
                    fixtures=[
                        SingleImageFixture(
                            category="wall_shelf",
                            label="Left shelves",
                            relative_position="left wall",
                            approx_size_impression="tall full-height",
                            material="painted_metal",
                            primary_color_hex="#F1F5F9",
                            secondary_color_hex="#1D4ED8",
                            shelf_levels=5,
                            visible_products_summary="Snacks and boxes",
                            confidence=0.85,
                        )
                    ],
                    lights_and_fans=[
                        SingleImageLightOrFan(
                            kind="ceiling_light",
                            description="LED tube light",
                            relative_position="ceiling center",
                            color_hex="#FFFFFF",
                            confidence=0.8,
                        )
                    ],
                    visible_products=[
                        SingleImageProductCluster(
                            category="snacks",
                            shape="pouch",
                            dominant_colors_hex=["#EF4444", "#F59E0B"],
                            location_hint="left wall shelves",
                            confidence=0.8,
                        )
                    ],
                    overall_confidence=0.82,
                    uncertain_or_occluded=["far right corner"],
                )
            )
        return SimpleNamespace(parsed=_sample_synthesized_scene())

    fake_client = SimpleNamespace(models=SimpleNamespace(generate_content=fake_generate_content))
    analyzer = GeminiVisionAnalyzer(client=fake_client, model="gemini-3.5-flash-lite")
    scene = analyzer.analyze_shop(images, out_dir)

    scene_file = out_dir / "scene.json"
    assert scene_file.is_file()
    loaded = json.loads(scene_file.read_text(encoding="utf-8"))
    assert loaded["room"]["is_approximate"] is True
    assert len(loaded["image_analyses"]) == 3
    assert len(loaded["objects"]) >= 6
    assert loaded["metadata"]["provider"] == "gemini-vision"
    assert scene["shop_name_or_type"] == "Lakshmi Kirana & Grocery Mart"


def test_image_analyzer_falls_back_on_503_unavailable(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    images = _create_dummy_shop_images(tmp_path / "uploads", count=1)
    seen_models: list[str] = []

    def fake_generate_content(*, model: str, contents: list, config) -> SimpleNamespace:
        seen_models.append(model)
        if model == "gemini-3.5-flash-lite":
            raise RuntimeError("503 UNAVAILABLE. This model is currently experiencing high demand.")
        return SimpleNamespace(
            parsed=SingleImageObservation(
                image_name="shop_view_1.jpg",
                view_type="wide_interior",
                camera_orientation_hint="front entrance",
                walls_summary="Cream walls",
                walls_color_hex="#F3EFE6",
                walls_material="painted_plaster",
                floor_summary="Tiles",
                floor_color_hex="#E5DFD3",
                floor_material="ceramic_tiles",
                ceiling_summary="White",
                ceiling_color_hex="#FFFFFF",
                ceiling_material="painted_plaster",
                fixtures=[],
                lights_and_fans=[],
                visible_products=[],
                overall_confidence=0.8,
                uncertain_or_occluded=[],
            )
        )

    monkeypatch.setattr("time.sleep", lambda _secs: None)
    fake_client = SimpleNamespace(models=SimpleNamespace(generate_content=fake_generate_content))
    analyzer = GeminiVisionAnalyzer(
        client=fake_client,
        model="gemini-3.5-flash-lite",
        fallback_models=["gemini-3.5-flash"],
    )
    obs = analyzer.analyze_single_image(images[0])
    assert obs.view_type == "wide_interior"
    assert "gemini-3.5-flash-lite" in seen_models
    assert "gemini-3.5-flash" in seen_models


def test_blender_generation_and_glb_validation(tmp_path: Path) -> None:
    scene_dict = _sample_synthesized_scene().model_dump()
    out_dir = tmp_path / "blender_out"
    analysis_dir = tmp_path / "analysis"

    stages: list[str] = []
    glb_path, normalized, shop_metadata = build_glb_from_scene(
        scene_json=scene_dict,
        output_dir=out_dir,
        analysis_dir=analysis_dir,
        shop_id="shop-test-001",
        job_id="gen-test-001",
        progress_cb=lambda stage, _pct, _msg: stages.append(stage),
    )

    assert glb_path.is_file()
    assert glb_path.name == "shop.glb"
    assert glb_path.stat().st_size > 10_000
    assert "BuildingScene" in stages
    assert "Exporting" in stages
    assert len(normalized["objects"]) >= 8
    assert (out_dir / "shop-metadata.json").is_file()
    assert (analysis_dir / "render_manifest.json").is_file()
    assert shop_metadata["shopId"] == "shop-test-001"
    assert len(shop_metadata["colliders"]) >= 5
    assert shop_metadata["entranceSpawn"]["y"] >= 1.5
    assert len(shop_metadata["products"]) >= 1
    assert all(p["price"] is None for p in shop_metadata["products"])

    report = validate_glb(glb_path, verify_blender_reimport=True, require_shopkeeper=True)
    assert report["valid"] is True
    assert report["mesh_count"] > 5
    assert report["material_count"] > 5
    assert report["image_count"] > 3
    assert report["shopkeeper_count"] == 1
    assert report["animation_count"] >= 1
    assert report["blender_reimport_verified"] is True
    assert report["blender_reimport"]["mesh_objects"] > 5
    assert len(report["blender_reimport"]["armatures"]) >= 1
    assert len(report["blender_reimport"]["shopkeepers"]) == 1
    assert len(report["blender_reimport"]["actions"]) >= 1
    assert (out_dir / "validation.json").is_file()


def test_glb_validator_rejects_corrupt_file(tmp_path: Path) -> None:
    bad_glb = tmp_path / "bad.glb"
    bad_glb.write_bytes(b"not a glb" * 200)
    with pytest.raises(GlbValidationError):
        validate_glb(bad_glb, verify_blender_reimport=False)


def test_fastapi_health_endpoint() -> None:
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["blenderAvailable"] is True
    assert "geminiConfigured" in body


def test_fastapi_reconstruct_reports_missing_api_key_as_failed(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.setattr("app.image_analyzer._SERVICE_ROOT", tmp_path)
    images = _create_dummy_shop_images(tmp_path / "uploads", count=3)
    out_dir = tmp_path / "gen"

    with TestClient(app) as client:
        resp = client.post(
            "/api/reconstruct",
            json={
                "job_id": "test-missing-key",
                "image_paths": [str(p) for p in images],
                "output_dir": str(out_dir),
            },
        )
        assert resp.status_code == 202
        status_resp = client.get("/api/reconstruct/test-missing-key/status")
        assert status_resp.status_code == 200
        body = status_resp.json()
        assert body["status"] == "Failed"
        assert "GEMINI_API_KEY" in (body["error"] or "")


def test_fastapi_reconstruct_end_to_end_with_mocked_analyzer(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    images = _create_dummy_shop_images(tmp_path / "uploads_8", count=8)
    out_dir = tmp_path / "gen_8"

    class FakeAnalyzer:
        def analyze_shop(self, image_paths: list[Path], output_dir: Path, progress_cb=None) -> dict:
            if progress_cb:
                progress_cb(25, "Mock analyzing 8 images...")
            scene_dict = _sample_synthesized_scene().model_dump()
            scene_dict["room"]["is_approximate"] = True
            scene_dict["metadata"] = {"provider": "gemini-vision", "image_count": len(image_paths)}
            (output_dir / "scene.json").write_text(json.dumps(scene_dict), encoding="utf-8")
            return scene_dict

    monkeypatch.setattr("app.main.GeminiVisionAnalyzer", FakeAnalyzer)

    with TestClient(app) as client:
        resp = client.post(
            "/api/reconstruct",
            json={
                "job_id": "test-e2e-8",
                "shop_id": "shop-e2e-1",
                "image_paths": [str(p) for p in images],
                "analysis_dir": str(out_dir / "analysis"),
                "output_dir": str(out_dir / "output"),
            },
        )
        assert resp.status_code == 202
        status_resp = client.get("/api/reconstruct/test-e2e-8/status")
        assert status_resp.status_code == 200
        body = status_resp.json()
        assert body["status"] == "Completed"
        assert body["progress"] == 100
        assert Path(body["model_path"]).is_file()
        assert Path(body["shop_metadata_path"]).is_file()
        assert body["shop_metadata"]["shopId"] == "shop-e2e-1"
        assert body["validation"]["valid"] is True
        assert body["validation"]["shopkeeper_count"] == 1
        assert body["validation"]["animation_count"] >= 1
        assert body["validation"]["blender_reimport_verified"] is True


def test_multi_shop_isolation(tmp_path: Path) -> None:
    scene_a = _sample_synthesized_scene().model_dump()
    scene_b = _sample_synthesized_scene().model_dump()
    scene_b["shop_name_or_type"] = "Narmada Mini Supermarket"
    scene_b["room"]["width_m"] = 8.4
    scene_b["room"]["depth_m"] = 9.5
    for obj in scene_b["objects"]:
        if obj["category"] == "billing_counter":
            obj["x_m"] = -2.4
            obj["y_m"] = -2.2
            obj["rotation_z_deg"] = 90.0

    dir_a = tmp_path / "shops" / "shop-alpha" / "generations" / "gen-1"
    dir_b = tmp_path / "shops" / "shop-beta" / "generations" / "gen-1"

    glb_a, _, meta_a = build_glb_from_scene(scene_a, dir_a / "output", analysis_dir=dir_a / "analysis", shop_id="shop-alpha", job_id="gen-1")
    glb_b, _, meta_b = build_glb_from_scene(scene_b, dir_b / "output", analysis_dir=dir_b / "analysis", shop_id="shop-beta", job_id="gen-1")

    assert glb_a.is_file() and glb_b.is_file()
    assert glb_a != glb_b
    assert meta_a["shopId"] == "shop-alpha"
    assert meta_b["shopId"] == "shop-beta"
    assert meta_a["roomBounds"]["maxX"] != meta_b["roomBounds"]["maxX"]
    assert meta_a["shopkeeper"]["position"] != meta_b["shopkeeper"]["position"]
    assert (dir_a / "output" / "shop-metadata.json").is_file()
    assert (dir_b / "output" / "shop-metadata.json").is_file()

