"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { useShopkeeperStore } from "@/lib/store/useShopkeeperStore";

function extractAssetProxyUrl(modelUrl?: string | null): string | null {
  if (!modelUrl) return null;
  const match = modelUrl.match(/\/assets\/([^/]+)\/content/i);
  if (match?.[1]) {
    return `/api/assets/${encodeURIComponent(match[1])}`;
  }
  return modelUrl;
}

function CarriedProductGlb({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const cloned = useMemo(() => scene.clone(), [scene]);
  return <primitive object={cloned} position={[0, -0.58, 0.16]} />;
}

const WALK_SPEED = 1.35;
const TURN_SPEED = 7.0;

function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * Math.min(1, alpha);
}

export function ShopkeeperAvatar() {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  const waypointIdxRef = useRef(0);
  const actionTimerRef = useRef(0);
  const walkCycleRef = useRef(0);

  const phase = useShopkeeperStore((s) => s.phase);
  const counterStandPos = useShopkeeperStore((s) => s.counterStandPos);
  const counterTopPos = useShopkeeperStore((s) => s.counterTopPos);
  const activeHotspot = useShopkeeperStore((s) => s.activeHotspot);
  const toProductPath = useShopkeeperStore((s) => s.toProductPath);
  const toCounterPath = useShopkeeperStore((s) => s.toCounterPath);
  const carriedProduct = useShopkeeperStore((s) => s.carriedProduct);

  const onReachedProduct = useShopkeeperStore((s) => s.onReachedProduct);
  const onPickedUp = useShopkeeperStore((s) => s.onPickedUp);
  const onReturnedToCounter = useShopkeeperStore((s) => s.onReturnedToCounter);
  const onPlacedOnCounter = useShopkeeperStore((s) => s.onPlacedOnCounter);

  // Place shopkeeper at counter start on scene init
  useEffect(() => {
    if (rootRef.current && phase === "idle") {
      rootRef.current.position.set(counterStandPos[0], 0, counterStandPos[2]);
    }
  }, [counterStandPos, phase]);

  // Reset waypoint/action timers on phase transitions
  useEffect(() => {
    waypointIdxRef.current = 0;
    actionTimerRef.current = 0;
  }, [phase]);

  useFrame((state, rawDelta) => {
    const root = rootRef.current;
    if (!root) return;
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    if (phase === "idle") {
      // Subtle breathing & face toward shop center/customer
      if (bodyRef.current) {
        bodyRef.current.position.y = Math.sin(t * 2.2) * 0.01;
      }
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, delta * 8);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, delta * 8);
      }
      if (leftArmRef.current && rightArmRef.current) {
        leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, 0.05, delta * 8);
        rightArmRef.current.rotation.x = THREE.MathUtils.lerp(rightArmRef.current.rotation.x, 0.05, delta * 8);
      }
      const targetYaw = Math.atan2(
        counterTopPos[0] - root.position.x,
        counterTopPos[2] - root.position.z
      );
      root.rotation.y = lerpAngle(root.rotation.y, targetYaw, delta * 5);
      return;
    }

    if (phase === "navigating_to_product" || phase === "returning_to_counter") {
      const path = phase === "navigating_to_product" ? toProductPath : toCounterPath;
      const wpIdx = waypointIdxRef.current;

      if (wpIdx >= path.length) {
        if (phase === "navigating_to_product") onReachedProduct();
        else onReturnedToCounter();
        return;
      }

      const target = path[wpIdx];
      const dx = target[0] - root.position.x;
      const dz = target[2] - root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.08) {
        waypointIdxRef.current = wpIdx + 1;
        return;
      }

      const step = Math.min(dist, WALK_SPEED * delta);
      root.position.x += (dx / dist) * step;
      root.position.z += (dz / dist) * step;

      const targetYaw = Math.atan2(dx, dz);
      root.rotation.y = lerpAngle(root.rotation.y, targetYaw, delta * TURN_SPEED);

      // Walking gait animation
      walkCycleRef.current += delta * 8.5;
      const swing = Math.sin(walkCycleRef.current) * 0.55;
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = swing;
        rightLegRef.current.rotation.x = -swing;
      }
      if (leftArmRef.current && rightArmRef.current) {
        leftArmRef.current.rotation.x = -swing * 0.7;
        // Keep right arm raised forward when carrying product
        rightArmRef.current.rotation.x =
          phase === "returning_to_counter" ? -0.95 : swing * 0.7;
      }
      if (bodyRef.current) {
        bodyRef.current.position.y = Math.abs(Math.sin(walkCycleRef.current)) * 0.035;
      }
      return;
    }

    if (phase === "picking_up") {
      actionTimerRef.current += delta;
      if (activeHotspot) {
        const yaw = Math.atan2(
          activeHotspot.position[0] - root.position.x,
          activeHotspot.position[2] - root.position.z
        );
        root.rotation.y = lerpAngle(root.rotation.y, yaw, delta * 8);
      }
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, delta * 10);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, delta * 10);
      }
      if (rightArmRef.current) {
        // Reach forward toward shelf
        rightArmRef.current.rotation.x = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.x,
          -1.45,
          delta * 8
        );
      }
      if (actionTimerRef.current >= 0.85) {
        onPickedUp();
      }
      return;
    }

    if (phase === "placing_on_counter") {
      actionTimerRef.current += delta;
      const yaw = Math.atan2(
        counterTopPos[0] - root.position.x,
        counterTopPos[2] - root.position.z
      );
      root.rotation.y = lerpAngle(root.rotation.y, yaw, delta * 8);
      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, delta * 10);
        rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, delta * 10);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = THREE.MathUtils.lerp(
          rightArmRef.current.rotation.x,
          -0.65,
          delta * 8
        );
      }
      if (actionTimerRef.current >= 0.65) {
        onPlacedOnCounter();
      }
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={bodyRef}>
        {/* Left Leg */}
        <group ref={leftLegRef} position={[-0.11, 0.72, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow>
            <boxGeometry args={[0.14, 0.66, 0.15]} />
            <meshStandardMaterial color="#2B2E33" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.68, 0.03]} castShadow>
            <boxGeometry args={[0.15, 0.08, 0.22]} />
            <meshStandardMaterial color="#181A18" roughness={0.7} />
          </mesh>
        </group>

        {/* Right Leg */}
        <group ref={rightLegRef} position={[0.11, 0.72, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow>
            <boxGeometry args={[0.14, 0.66, 0.15]} />
            <meshStandardMaterial color="#2B2E33" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.68, 0.03]} castShadow>
            <boxGeometry args={[0.15, 0.08, 0.22]} />
            <meshStandardMaterial color="#181A18" roughness={0.7} />
          </mesh>
        </group>

        {/* Torso + Forest Apron */}
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[0.42, 0.56, 0.24]} />
          <meshStandardMaterial color="#EDE8DF" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.98, 0.125]} castShadow>
          <boxGeometry args={[0.34, 0.48, 0.02]} />
          <meshStandardMaterial color="#1B3B2B" roughness={0.65} />
        </mesh>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.28, 1.26, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.11, 0.46, 0.11]} />
            <meshStandardMaterial color="#D9A679" roughness={0.7} />
          </mesh>
        </group>

        {/* Right Arm + Exact Carried 3D Product */}
        <group ref={rightArmRef} position={[0.28, 1.26, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <boxGeometry args={[0.11, 0.46, 0.11]} />
            <meshStandardMaterial color="#D9A679" roughness={0.7} />
          </mesh>
          {carriedProduct && (() => {
            const proxyUrl = extractAssetProxyUrl(carriedProduct.modelUrl);
            return proxyUrl ? (
              <Suspense fallback={null}>
                <CarriedProductGlb url={proxyUrl} />
              </Suspense>
            ) : (
              <mesh position={[0, -0.46, 0.14]} castShadow>
                <boxGeometry args={[0.22, 0.28, 0.14]} />
                <meshStandardMaterial color="#EDE8DF" roughness={0.5} />
              </mesh>
            );
          })()}
        </group>

        {/* Head + Hair + Eyes */}
        <group position={[0, 1.48, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.14, 24, 24]} />
            <meshStandardMaterial color="#D9A679" roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.06, -0.02]} castShadow>
            <sphereGeometry args={[0.145, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
            <meshStandardMaterial color="#1C1917" roughness={0.85} />
          </mesh>
          {/* Eyes */}
          <mesh position={[-0.048, 0.015, 0.128]}>
            <sphereGeometry args={[0.016, 10, 10]} />
            <meshStandardMaterial color="#181A18" />
          </mesh>
          <mesh position={[0.048, 0.015, 0.128]}>
            <sphereGeometry args={[0.016, 10, 10]} />
            <meshStandardMaterial color="#181A18" />
          </mesh>
        </group>
      </group>
    </group>
  );
}
