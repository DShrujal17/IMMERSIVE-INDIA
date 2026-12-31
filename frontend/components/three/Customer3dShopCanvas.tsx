"use client";

import { Component, Suspense, useEffect, useMemo, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Billboard, Line, Text, useGLTF } from "@react-three/drei";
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

function ShopBaseModel({
  url,
  hotspots,
}: {
  url: string;
  hotspots: HotspotItemResponse[];
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);

  useEffect(() => {
    const replacements = hotspots.filter((h) => h.replacesDefaultMesh);
    const box = new THREE.Box3();
    const center = new THREE.Vector3();

    cloned.traverse((obj) => {
      // Hide any static baked-in shopkeeper mesh so only our single animated ShopkeeperAvatar appears
      if (obj.name.toLowerCase().includes("shopkeeper")) {
        obj.visible = false;
        return;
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
  }, [cloned, hotspots]);

  return <primitive object={cloned} />;
}

function PlacedProductGlb({
  url,
  position,
  rotation,
}: {
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);
  return <primitive object={cloned} position={position} rotation={rotation} />;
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
                  />
                ) : (
                  <mesh position={[item.position[0], item.position[1] + 0.12, item.position[2]]} castShadow>
                    <boxGeometry args={[0.2, 0.24, 0.14]} />
                    <meshStandardMaterial color="#C98A2B" roughness={0.5} />
                  </mesh>
                )}
                <Billboard position={[item.position[0], item.position[1] + 0.36, item.position[2]]}>
                  <Text
                    fontSize={0.07}
                    color="#181A18"
                    outlineWidth={0.012}
                    outlineColor="#F7F5F0"
                    anchorX="center"
                    anchorY="middle"
                  >
                    {item.product.name}
                  </Text>
                </Billboard>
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
