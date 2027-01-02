"use client";

import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Line, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { HotspotItemResponse } from "@/lib/api/types";
import { getNavDebugCells } from "@/lib/three/navGrid";
import { useShopkeeperStore } from "@/lib/store/useShopkeeperStore";
import { ShopkeeperAvatar } from "./ShopkeeperAvatar";
import { FirstPersonController } from "./FirstPersonController";

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };
  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full items-center justify-center bg-sand/60 p-6 text-center text-xs text-stone">
          Unable to render the 3D shop experience. Try refreshing the page.
        </div>
      );
    }
    return this.props.children;
  }
}

function extractAssetProxyUrl(modelUrl?: string | null): string | null {
  if (!modelUrl) return null;
  const match = modelUrl.match(/\/assets\/([^/]+)\/content/i);
  if (match?.[1]) {
    return `/api/assets/${encodeURIComponent(match[1])}`;
  }
  return modelUrl;
}

function createUpiQrTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Clean white quiet-zone background (matches standard QR code)
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Deterministic 25x25 QR matrix with 3 finder patterns + 1 alignment pattern
  const size = 25;
  const margin = 20;
  const qrSize = canvas.width - margin * 2;
  const cell = qrSize / size;

  const isFinder = (r: number, c: number) =>
    (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);

  const isAlignment = (r: number, c: number) =>
    r >= size - 9 && r <= size - 5 && c >= size - 9 && c <= size - 5;

  const drawFinder = (r0: number, c0: number) => {
    ctx.fillStyle = "#000000";
    ctx.fillRect(margin + c0 * cell, margin + r0 * cell, 7 * cell, 7 * cell);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(margin + (c0 + 1) * cell, margin + (r0 + 1) * cell, 5 * cell, 5 * cell);
    ctx.fillStyle = "#000000";
    ctx.fillRect(margin + (c0 + 2) * cell, margin + (r0 + 2) * cell, 3 * cell, 3 * cell);
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Bottom-right alignment pattern (5x5)
  const ar = size - 9;
  const ac = size - 9;
  ctx.fillStyle = "#000000";
  ctx.fillRect(margin + ac * cell, margin + ar * cell, 5 * cell, 5 * cell);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(margin + (ac + 1) * cell, margin + (ar + 1) * cell, 3 * cell, 3 * cell);
  ctx.fillStyle = "#000000";
  ctx.fillRect(margin + (ac + 2) * cell, margin + (ar + 2) * cell, cell, cell);

  ctx.fillStyle = "#000000";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c) || isAlignment(r, c)) continue;
      const isTiming = (r === 6 || c === 6) && (r + c) % 2 === 0;
      const hash = (r * 37 + c * 17 + r * c * 13) % 11;
      if (isTiming || hash < 5) {
        ctx.fillRect(
          Math.floor(margin + c * cell),
          Math.floor(margin + r * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function ShopBaseModel({
  url,
  hotspots,
}: {
  url: string;
  hotspots: HotspotItemResponse[];
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);

  const qrTexture = useMemo(() => createUpiQrTexture(), []);

  useEffect(() => {
    const replacements = hotspots.filter((h) => h.replacesDefaultMesh);
    const box = new THREE.Box3();
    const center = new THREE.Vector3();

    cloned.updateMatrixWorld(true);
    let counterObj: THREE.Object3D | null = null;
    const bottleWorldCenters: THREE.Vector3[] = [];

    cloned.traverse((obj) => {
      // Hide any static baked-in shopkeeper mesh so only our single animated ShopkeeperAvatar appears
      if (obj.name.toLowerCase().includes("shopkeeper")) {
        obj.visible = false;
        return;
      }
      if (obj.name.startsWith("BillingCounter")) {
        counterObj = obj;
      }
      if (obj.name.startsWith("CounterBottle") && obj instanceof THREE.Mesh) {
        const bCenter = new THREE.Vector3();
        new THREE.Box3().setFromObject(obj).getCenter(bCenter);
        bottleWorldCenters.push(bCenter);
      }
      if (!(obj instanceof THREE.Mesh)) return;
      const isProductMesh =
        obj.name.startsWith("S_") ||
        obj.name.startsWith("R_") ||
        obj.name.startsWith("Stand_") ||
        obj.name.startsWith("CrateTop_");
      if (!isProductMesh) return;

      box.setFromObject(obj);
      box.getCenter(center);

      const shouldHide = replacements.some((h) => {
        const dx = center.x - h.position[0];
        const dy = center.y - h.position[1];
        const dz = center.z - h.position[2];
        return Math.sqrt(dx * dx + dy * dy + dz * dz) < 0.55;
      });
      obj.visible = !shouldHide;
    });

    if (counterObj && qrTexture && bottleWorldCenters.length > 0) {
      const existing = cloned.getObjectByName("ProceduralUpiQrSticker");
      if (existing) cloned.remove(existing);

      const avgBottles = bottleWorldCenters
        .reduce((acc, p) => acc.add(p), new THREE.Vector3())
        .divideScalar(bottleWorldCenters.length);

      const counterBox = new THREE.Box3().setFromObject(counterObj);
      const counterCenter = new THREE.Vector3();
      counterBox.getCenter(counterCenter);

      // Move 0.17m from the bottles toward the counter center (where the QR standee sits)
      const toCounterCenter = new THREE.Vector3(
        counterCenter.x - avgBottles.x,
        0,
        counterCenter.z - avgBottles.z
      ).normalize();

      const frontSign = avgBottles.z >= counterCenter.z ? 1 : -1;

      const sticker = new THREE.Mesh(
        new THREE.PlaneGeometry(0.084, 0.084),
        new THREE.MeshBasicMaterial({ map: qrTexture, side: THREE.DoubleSide })
      );
      sticker.name = "ProceduralUpiQrSticker";
      sticker.position.set(
        avgBottles.x + toCounterCenter.x * 0.17,
        avgBottles.y - 0.032,
        avgBottles.z + frontSign * 0.044
      );
      sticker.rotation.set(frontSign * (-Math.PI / 15), 0, 0);
      cloned.add(sticker);
    }
  }, [cloned, hotspots, qrTexture]);

  return <primitive object={cloned} />;
}

function PlacedProductGlb({
  url,
  position,
  rotation,
  scale = 1,
}: {
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale?: number;
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);
  return <primitive object={cloned} position={position} rotation={rotation} scale={scale} />;
}

function NavMeshOverlay() {
  const navGrid = useShopkeeperStore((s) => s.navGrid);
  const phase = useShopkeeperStore((s) => s.phase);
  const toProductPath = useShopkeeperStore((s) => s.toProductPath);
  const toCounterPath = useShopkeeperStore((s) => s.toCounterPath);

  const cells = useMemo(
    () => (navGrid ? getNavDebugCells(navGrid) : { walkableCells: [], blockedCells: [] }),
    [navGrid]
  );

  const activePath = useMemo(() => {
    const path = phase === "returning_to_counter" ? toCounterPath : toProductPath;
    return path.map((p) => [p[0], 0.04, p[2]] as [number, number, number]);
  }, [phase, toProductPath, toCounterPath]);

  if (!navGrid) return null;

  return (
    <group>
      {cells.walkableCells.map((pos, idx) => (
        <mesh
          key={`w-${idx}`}
          position={[pos[0], 0.015, pos[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[navGrid.cellSize * 0.86, navGrid.cellSize * 0.86]} />
          <meshBasicMaterial color="#1B3B2B" transparent opacity={0.22} />
        </mesh>
      ))}
      {cells.blockedCells.map((pos, idx) => (
        <mesh
          key={`b-${idx}`}
          position={[pos[0], 0.015, pos[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[navGrid.cellSize * 0.86, navGrid.cellSize * 0.86]} />
          <meshBasicMaterial color="#991B1B" transparent opacity={0.22} />
        </mesh>
      ))}
      {activePath.length >= 2 && (
        <Line points={activePath} color="#D97706" lineWidth={3} />
      )}
    </group>
  );
}

export default function Customer3dShopCanvas({
  shopModelUrl,
  hotspots,
  spawnPoint,
  showNavMesh,
}: {
  shopModelUrl: string;
  hotspots: HotspotItemResponse[];
  spawnPoint: [number, number, number];
  showNavMesh: boolean;
}) {
  const counterItems = useShopkeeperStore((s) => s.counterItems);

  return (
    <SceneErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: spawnPoint, fov: 60, near: 0.08, far: 60 }}
        className="h-full w-full"
      >
        <color attach="background" args={["#F7F5F0"]} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[5, 9, 5]} intensity={1.1} castShadow />
        <directionalLight position={[-5, 6, -4]} intensity={0.45} />

        <Suspense fallback={null}>
          <ShopBaseModel url={shopModelUrl} hotspots={hotspots} />

          {/* Placed 3D products (no editor dots visible to customers) */}
          {hotspots.map((hs) => {
            const proxy = extractAssetProxyUrl(hs.product?.modelUrl);
            if (!proxy) return null;
            return (
              <PlacedProductGlb
                key={hs.id}
                url={proxy}
                position={hs.position}
                rotation={hs.rotation}
              />
            );
          })}

          {/* Virtual Shopkeeper */}
          <ShopkeeperAvatar />

          {/* Products placed on counter */}
          {counterItems.map((item) => {
            const proxy = extractAssetProxyUrl(item.product.modelUrl);
            return (
              <group key={item.key}>
                {proxy ? (
                  <PlacedProductGlb
                    url={proxy}
                    position={item.position}
                    rotation={[0, 0, 0]}
                    scale={0.62}
                  />
                ) : (
                  <mesh position={[item.position[0], item.position[1] + 0.12, item.position[2]]} castShadow>
                    <boxGeometry args={[0.2, 0.24, 0.14]} />
                    <meshStandardMaterial color="#C98A2B" roughness={0.5} />
                  </mesh>
                )}
              </group>
            );
          })}

          {showNavMesh && <NavMeshOverlay />}
        </Suspense>

        <FirstPersonController spawnPoint={spawnPoint} />
      </Canvas>
    </SceneErrorBoundary>
  );
}
