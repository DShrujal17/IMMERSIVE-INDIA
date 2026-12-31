"use client";

import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { Billboard, OrbitControls, Text, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { HotspotItemResponse } from "@/lib/api/types";

export interface ShelfPlaceholder {
  slotId: string;
  shelfId: string;
  kind?: "default_product" | "empty_slot" | string;
  meshPrefix?: string | null;
  defaultTitle?: string | null;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  pickupPosition: [number, number, number];
}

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
          Unable to render 3D shop. Try refreshing the page.
        </div>
      );
    }
    return this.props.children;
  }
}

function ShopBaseModel({
  url,
  hotspots,
  addingEmptySlot,
  onEmptyShelfClick,
}: {
  url: string;
  hotspots: HotspotItemResponse[];
  addingEmptySlot: boolean;
  onEmptyShelfClick: (point: [number, number, number], objectName: string) => void;
}) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);

  // Hide old default product meshes in shop.glb when replaced by an Owner's new 3D product
  useEffect(() => {
    const replacements = hotspots.filter((h) => h.replacesDefaultMesh);
    const box = new THREE.Box3();
    const center = new THREE.Vector3();

    cloned.traverse((obj) => {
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

  function handleClick(e: ThreeEvent<MouseEvent>) {
    if (!addingEmptySlot) return;
    e.stopPropagation();
    const pt = e.point;
    onEmptyShelfClick(
      [Number(pt.x.toFixed(3)), Number(pt.y.toFixed(3)), Number(pt.z.toFixed(3))],
      e.object?.name || "Shelf"
    );
  }

  return <primitive object={cloned} onClick={handleClick} />;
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

function extractAssetProxyUrl(modelUrl?: string | null): string | null {
  if (!modelUrl) return null;
  const match = modelUrl.match(/\/assets\/([^/]+)\/content/i);
  if (match?.[1]) {
    return `/api/assets/${encodeURIComponent(match[1])}`;
  }
  return modelUrl;
}

function ShelfDotMarker({
  slot,
  onSelect,
}: {
  slot: ShelfPlaceholder;
  onSelect: (slot: ShelfPlaceholder) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const isDefaultProduct = slot.kind === "default_product";
  const color = isDefaultProduct
    ? hovered
      ? "#D97706"
      : "#B45309"
    : hovered
      ? "#12281D"
      : "#1B3B2B";

  return (
    <group
      position={slot.position}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "auto";
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onSelect(slot);
      }}
    >
      <mesh position={[0, 0.14, 0]}>
        <sphereGeometry args={[hovered ? 0.085 : 0.068, 20, 20]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={hovered ? 0.45 : 0.2}
        />
      </mesh>
      <Billboard position={[0, 0.28, 0]}>
        <Text
          fontSize={0.085}
          color="#F7F5F0"
          outlineWidth={0.015}
          outlineColor="#181A18"
          anchorX="center"
          anchorY="middle"
        >
          {isDefaultProduct
            ? hovered
              ? `+ ${slot.defaultTitle ?? "Claim Product"}`
              : "•"
            : "+"}
        </Text>
      </Billboard>
    </group>
  );
}

export default function Manage3dShopCanvas({
  shopModelUrl,
  placeholders,
  hotspots,
  addingEmptySlot,
  onSelectPlaceholder,
  onSelectHotspot,
  onEmptyShelfClick,
}: {
  shopModelUrl: string;
  placeholders: ShelfPlaceholder[];
  hotspots: HotspotItemResponse[];
  addingEmptySlot: boolean;
  onSelectPlaceholder: (slot: ShelfPlaceholder) => void;
  onSelectHotspot: (hotspot: HotspotItemResponse) => void;
  onEmptyShelfClick: (point: [number, number, number], objectName: string) => void;
}) {
  const occupiedSlots = useMemo(
    () => new Set(hotspots.map((h) => h.slotId)),
    [hotspots]
  );

  const freePlaceholders = useMemo(
    () => placeholders.filter((p) => !occupiedSlots.has(p.slotId)),
    [placeholders, occupiedSlots]
  );

  return (
    <SceneErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 2.2, 4.2], fov: 55 }}
        className="h-full w-full"
      >
        <color attach="background" args={["#F7F5F0"]} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[5, 9, 5]} intensity={1.1} castShadow />
        <directionalLight position={[-5, 6, -4]} intensity={0.45} />

        <Suspense fallback={null}>
          <ShopBaseModel
            url={shopModelUrl}
            hotspots={hotspots}
            addingEmptySlot={addingEmptySlot}
            onEmptyShelfClick={onEmptyShelfClick}
          />

          {/* Free shelf dots (default_product = amber, empty_slot = forest green +) */}
          {freePlaceholders.map((slot) => (
            <ShelfDotMarker
              key={slot.slotId}
              slot={slot}
              onSelect={onSelectPlaceholder}
            />
          ))}

          {/* Assigned / Replaced 3D Products */}
          {hotspots.map((hotspot) => {
            const productProxy = extractAssetProxyUrl(hotspot.product?.modelUrl);
            return (
              <group
                key={hotspot.id}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectHotspot(hotspot);
                }}
              >
                {productProxy ? (
                  <PlacedProductGlb
                    url={productProxy}
                    position={hotspot.position}
                    rotation={hotspot.rotation}
                  />
                ) : (
                  // Kept existing default 3D mesh on shelf; show subtle ring indicator in editor
                  <mesh position={[hotspot.position[0], hotspot.position[1] + 0.02, hotspot.position[2]]}>
                    <cylinderGeometry args={[0.12, 0.12, 0.02, 20]} />
                    <meshStandardMaterial color="#1B3B2B" transparent opacity={0.55} />
                  </mesh>
                )}
                <Billboard
                  position={[
                    hotspot.position[0],
                    hotspot.position[1] + 0.42,
                    hotspot.position[2],
                  ]}
                >
                  <Text
                    fontSize={0.075}
                    color="#181A18"
                    outlineWidth={0.014}
                    outlineColor="#F7F5F0"
                    anchorX="center"
                    anchorY="middle"
                  >
                    {`${hotspot.product?.name ?? "Product"} · ₹${hotspot.product?.price ?? "0"}`}
                  </Text>
                </Billboard>
              </group>
            );
          })}
        </Suspense>

        <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
      </Canvas>
    </SceneErrorBoundary>
  );
}
