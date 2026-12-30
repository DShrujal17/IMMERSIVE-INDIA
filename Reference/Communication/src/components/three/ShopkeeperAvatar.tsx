'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  AISLE_ENTRY_WAYPOINT,
  DESK_POSITION,
  DESK_ROTATION_Y,
} from '@/lib/storeLocations';
import { useShopStore } from '@/store/useShopStore';
import { IndianProductMesh } from './IndianProductMesh';

interface ShopkeeperAvatarProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
}

type WalkPhase =
  | 'at_desk'
  | 'to_aisle'
  | 'to_shelf'
  | 'picking'
  | 'return_aisle'
  | 'return_desk';

function normalizeAngle(a: number): number {
  let angle = a;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

// Product is rendered directly in the shopkeeper's right hand via IndianProductMesh

/**
 * Interactive 3D Indian Kariyana shopkeeper with articulated legs,
 * realistic walking gait, shelf-picking, bag carrying, handover,
 * camera look-at tracking, and lip synchronization.
 */
export const ShopkeeperAvatar: React.FC<ShopkeeperAvatarProps> = ({
  position = DESK_POSITION,
  rotation = [0, DESK_ROTATION_Y, 0],
}) => {
  const { camera } = useThree();
  const animationState = useShopStore((s) => s.animationState);
  const lipSyncAmplitude = useShopStore((s) => s.lipSyncAmplitude);
  const fetchTask = useShopStore((s) => s.fetchTask);
  const completeFetchTask = useShopStore((s) => s.completeFetchTask);
  const setAnimationState = useShopStore((s) => s.setAnimationState);

  const [holdingProduct, setHoldingProduct] = useState(false);

  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftEyelidRef = useRef<THREE.Mesh>(null);
  const rightEyelidRef = useRef<THREE.Mesh>(null);
  const mouthInnerRef = useRef<THREE.Mesh>(null);
  const lowerLipRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);

  // Articulated legs (hips + knees)
  const leftHipRef = useRef<THREE.Group>(null);
  const rightHipRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const walkPhaseRef = useRef<WalkPhase>('at_desk');
  const walkCycleRef = useRef(0);
  const pickTimerRef = useRef(0);
  const handoverTimerRef = useRef(0);
  const blinkTimerRef = useRef(0);
  const nextBlinkRef = useRef(2.8);

  // Start walking when a new fetchTask arrives
  useEffect(() => {
    if (fetchTask) {
      walkPhaseRef.current = 'to_aisle';
      pickTimerRef.current = 0;
      setHoldingProduct(false);
    }
  }, [fetchTask]);

  // Reset handover timer when handover begins
  useEffect(() => {
    if (animationState === 'handover') {
      handoverTimerRef.current = 0;
    }
  }, [animationState]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const lerpSpeed = Math.min(1, dt * 8);

    const root = rootRef.current;
    if (!root) return;

    // ------------------------------------------------------------------
    // 1. Waypoint Walking & Shelf-Picking State Machine
    // ------------------------------------------------------------------
    let isCurrentlyWalking = false;
    let isCurrentlyPicking = false;

    if (fetchTask && walkPhaseRef.current !== 'at_desk') {
      const phase = walkPhaseRef.current;
      const walkSpeed = 1.65;

      const moveTowards = (target: [number, number, number]): boolean => {
        const dx = target[0] - root.position.x;
        const dz = target[2] - root.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.08) {
          root.position.x = target[0];
          root.position.z = target[2];
          return true;
        }

        const step = Math.min(dist, walkSpeed * dt);
        root.position.x += (dx / dist) * step;
        root.position.z += (dz / dist) * step;

        const targetYaw = Math.atan2(dx, dz);
        const diff = normalizeAngle(targetYaw - root.rotation.y);
        root.rotation.y += diff * Math.min(1, dt * 10);
        return false;
      };

      if (phase === 'to_aisle') {
        isCurrentlyWalking = true;
        if (moveTowards(AISLE_ENTRY_WAYPOINT)) {
          walkPhaseRef.current = 'to_shelf';
        }
      } else if (phase === 'to_shelf') {
        isCurrentlyWalking = true;
        if (moveTowards(fetchTask.walkTo)) {
          walkPhaseRef.current = 'picking';
          pickTimerRef.current = 0;
          setAnimationState('picking');
        }
      } else if (phase === 'picking') {
        isCurrentlyPicking = true;
        pickTimerRef.current += dt;

        // Turn to face the shelf
        const dx = fetchTask.lookAt[0] - root.position.x;
        const dz = fetchTask.lookAt[2] - root.position.z;
        const shelfYaw = Math.atan2(dx, dz);
        const diff = normalizeAngle(shelfYaw - root.rotation.y);
        root.rotation.y += diff * Math.min(1, dt * 8);

        if (pickTimerRef.current > 0.45 && !holdingProduct) {
          setHoldingProduct(true);
        }
        if (pickTimerRef.current >= 1.05) {
          walkPhaseRef.current = 'return_aisle';
          setAnimationState('walking');
        }
      } else if (phase === 'return_aisle') {
        isCurrentlyWalking = true;
        if (moveTowards(AISLE_ENTRY_WAYPOINT)) {
          walkPhaseRef.current = 'return_desk';
        }
      } else if (phase === 'return_desk') {
        isCurrentlyWalking = true;
        if (moveTowards(DESK_POSITION)) {
          walkPhaseRef.current = 'at_desk';
          setHoldingProduct(false);
          completeFetchTask();
        }
      }
    } else {
      // Settle smoothly back at desk facing the customer
      root.position.x = THREE.MathUtils.lerp(root.position.x, position[0], lerpSpeed);
      root.position.z = THREE.MathUtils.lerp(root.position.z, position[2], lerpSpeed);
      const diff = normalizeAngle(rotation[1] - root.rotation.y);
      root.rotation.y += diff * lerpSpeed;
    }

    // Handover timer auto-returns to idle
    if (animationState === 'handover') {
      handoverTimerRef.current += dt;
      if (handoverTimerRef.current > 2.4) {
        const { isSpeaking, isListening } = useShopStore.getState();
        setAnimationState(isSpeaking ? 'speaking' : isListening ? 'listening' : 'idle');
      }
    }

    // ------------------------------------------------------------------
    // 2. Articulated Leg Stride + Vertical Bounce
    // ------------------------------------------------------------------
    if (
      leftHipRef.current &&
      rightHipRef.current &&
      leftKneeRef.current &&
      rightKneeRef.current
    ) {
      if (isCurrentlyWalking) {
        walkCycleRef.current += dt * 8.5;
        const swing = Math.sin(walkCycleRef.current) * 0.55;
        const leftKneeBend = Math.max(0, -Math.sin(walkCycleRef.current)) * 0.65;
        const rightKneeBend = Math.max(0, Math.sin(walkCycleRef.current)) * 0.65;

        leftHipRef.current.rotation.x = swing;
        rightHipRef.current.rotation.x = -swing;
        leftKneeRef.current.rotation.x = leftKneeBend;
        rightKneeRef.current.rotation.x = rightKneeBend;

        // Subtle natural stride bounce
        root.position.y = Math.abs(Math.sin(walkCycleRef.current)) * 0.032;
      } else {
        leftHipRef.current.rotation.x = THREE.MathUtils.lerp(
          leftHipRef.current.rotation.x,
          0,
          lerpSpeed
        );
        rightHipRef.current.rotation.x = THREE.MathUtils.lerp(
          rightHipRef.current.rotation.x,
          0,
          lerpSpeed
        );
        leftKneeRef.current.rotation.x = THREE.MathUtils.lerp(
          leftKneeRef.current.rotation.x,
          0,
          lerpSpeed
        );
        rightKneeRef.current.rotation.x = THREE.MathUtils.lerp(
          rightKneeRef.current.rotation.x,
          0,
          lerpSpeed
        );
        root.position.y = THREE.MathUtils.lerp(root.position.y, 0, lerpSpeed);
      }
    }

    // ------------------------------------------------------------------
    // 3. Breathing & Torso Lean
    // ------------------------------------------------------------------
    if (torsoRef.current) {
      const breathSpeed = animationState === 'speaking' ? 3.0 : 1.7;
      const breathAmp = animationState === 'speaking' ? 0.015 : 0.01;
      torsoRef.current.scale.y = THREE.MathUtils.lerp(
        torsoRef.current.scale.y,
        1 + Math.sin(t * breathSpeed) * breathAmp,
        lerpSpeed
      );

      const targetLeanX =
        isCurrentlyWalking || animationState === 'handover'
          ? 0.1
          : animationState === 'listening'
            ? 0.08
            : animationState === 'greeting'
              ? 0.05
              : 0;
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(
        torsoRef.current.rotation.x,
        targetLeanX,
        lerpSpeed
      );
    }

    // ------------------------------------------------------------------
    // 4. Camera Look-At Tracking + Head Expressions
    // ------------------------------------------------------------------
    if (headGroupRef.current) {
      const headWorldPos = new THREE.Vector3();
      headGroupRef.current.getWorldPosition(headWorldPos);

      let targetYaw = 0;
      let targetPitch = 0;
      let targetRoll = 0;

      if (isCurrentlyWalking) {
        // Look ahead while walking
        targetYaw = 0;
        targetPitch = 0.04;
      } else if (isCurrentlyPicking) {
        targetYaw = 0;
        targetPitch = -0.05;
      } else {
        const toCam = camera.position.clone().sub(headWorldPos);
        const worldYaw = Math.atan2(toCam.x, toCam.z);
        const rawYaw = normalizeAngle(worldYaw - root.rotation.y);
        const pitchToCam = -Math.atan2(
          toCam.y,
          Math.sqrt(toCam.x * toCam.x + toCam.z * toCam.z)
        );

        targetYaw = THREE.MathUtils.clamp(rawYaw, -0.6, 0.6);
        targetPitch = THREE.MathUtils.clamp(pitchToCam, -0.25, 0.25);

        if (animationState === 'listening') {
          targetRoll = 0.09;
          targetPitch += Math.sin(t * 2.5) * 0.03;
        } else if (animationState === 'thinking') {
          targetYaw = THREE.MathUtils.clamp(rawYaw * 0.4 + 0.22, -0.5, 0.5);
          targetPitch = -0.14 + Math.sin(t * 1.4) * 0.02;
          targetRoll = -0.06;
        } else if (animationState === 'speaking') {
          targetYaw += Math.sin(t * 2.4) * 0.05;
          targetPitch += Math.sin(t * 3.8) * 0.035;
          targetRoll = Math.sin(t * 1.9) * 0.03;
        } else if (animationState === 'greeting') {
          targetPitch += Math.sin(t * 3.2) * 0.06;
        } else {
          targetYaw += Math.sin(t * 0.6) * 0.03;
        }
      }

      headGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.y,
        targetYaw,
        lerpSpeed
      );
      headGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.x,
        targetPitch,
        lerpSpeed
      );
      headGroupRef.current.rotation.z = THREE.MathUtils.lerp(
        headGroupRef.current.rotation.z,
        targetRoll,
        lerpSpeed
      );
    }

    // ------------------------------------------------------------------
    // 5. Natural Blinking
    // ------------------------------------------------------------------
    blinkTimerRef.current += dt;
    let blinkAmount = 0;
    if (blinkTimerRef.current >= nextBlinkRef.current) {
      const blinkProgress =
        (blinkTimerRef.current - nextBlinkRef.current) / 0.16;
      if (blinkProgress <= 1) {
        blinkAmount = Math.sin(blinkProgress * Math.PI);
      } else {
        blinkTimerRef.current = 0;
        nextBlinkRef.current = 2.4 + Math.random() * 2.6;
      }
    }
    const eyelidScaleY = 0.08 + blinkAmount * 0.95;
    if (leftEyelidRef.current && rightEyelidRef.current) {
      leftEyelidRef.current.scale.y = eyelidScaleY;
      rightEyelidRef.current.scale.y = eyelidScaleY;
    }

    // ------------------------------------------------------------------
    // 6. Lip Synchronization
    // ------------------------------------------------------------------
    if (mouthInnerRef.current && lowerLipRef.current) {
      const targetOpen =
        animationState === 'speaking'
          ? Math.max(0.08, lipSyncAmplitude)
          : 0.02;

      mouthInnerRef.current.scale.y = THREE.MathUtils.lerp(
        mouthInnerRef.current.scale.y,
        0.15 + targetOpen * 1.4,
        Math.min(1, dt * 18)
      );
      lowerLipRef.current.position.y = THREE.MathUtils.lerp(
        lowerLipRef.current.position.y,
        -0.068 - targetOpen * 0.028,
        Math.min(1, dt * 18)
      );
    }

    // ------------------------------------------------------------------
    // 7. Arm & Hand Gestures
    // ------------------------------------------------------------------
    if (
      leftArmRef.current &&
      rightArmRef.current &&
      leftForearmRef.current &&
      rightForearmRef.current
    ) {
      let lShoulderX = 0.18;
      let lShoulderZ = 0.16;
      let rShoulderX = 0.18;
      let rShoulderZ = -0.16;
      let lElbowX = -0.55;
      let rElbowX = -0.55;

      if (isCurrentlyWalking) {
        const armSwing = Math.sin(walkCycleRef.current) * 0.42;
        lShoulderX = -armSwing;
        lShoulderZ = 0.12;
        lElbowX = -0.35;

        if (holdingProduct) {
          // Hold right arm slightly forward while carrying the product
          rShoulderX = -0.35;
          rShoulderZ = -0.14;
          rElbowX = -0.65;
        } else {
          rShoulderX = armSwing;
          rShoulderZ = -0.12;
          rElbowX = -0.35;
        }
      } else if (isCurrentlyPicking) {
        // Reach out toward shelf
        rShoulderX = -1.05;
        rShoulderZ = -0.08;
        rElbowX = -0.35;
        lShoulderX = 0.15;
        lElbowX = -0.55;
      } else if (animationState === 'handover') {
        // Extend both arms warmly to hand over the bag across the desk
        lShoulderX = -0.78;
        lShoulderZ = 0.08;
        lElbowX = -0.4;
        rShoulderX = -0.78;
        rShoulderZ = -0.08;
        rElbowX = -0.4;
      } else if (animationState === 'greeting') {
        rShoulderX = -0.65;
        rShoulderZ = -0.35;
        rElbowX = -1.1 + Math.sin(t * 5.0) * 0.18;
        lShoulderX = 0.12;
        lElbowX = -0.65;
      } else if (animationState === 'listening') {
        lShoulderX = 0.25;
        rShoulderX = 0.25;
        lElbowX = -0.85;
        rElbowX = -0.85;
      } else if (animationState === 'thinking') {
        rShoulderX = -0.52;
        rShoulderZ = -0.1;
        rElbowX = -1.55 + Math.sin(t * 1.8) * 0.04;
        lShoulderX = 0.22;
        lElbowX = -0.75;
      } else if (animationState === 'speaking') {
        lShoulderX = -0.15 + Math.sin(t * 3.1) * 0.12;
        lShoulderZ = 0.24 + Math.cos(t * 2.4) * 0.06;
        lElbowX = -0.95 + Math.sin(t * 3.8) * 0.16;

        rShoulderX = -0.2 + Math.cos(t * 3.4) * 0.14;
        rShoulderZ = -0.24 - Math.sin(t * 2.6) * 0.06;
        rElbowX = -0.95 + Math.cos(t * 4.1) * 0.18;
      } else {
        lShoulderX = 0.18 + Math.sin(t * 1.2) * 0.02;
        rShoulderX = 0.18 + Math.cos(t * 1.2) * 0.02;
        lElbowX = -0.62 + Math.sin(t * 1.0) * 0.03;
        rElbowX = -0.62 + Math.cos(t * 1.0) * 0.03;
      }

      leftArmRef.current.rotation.x = THREE.MathUtils.lerp(
        leftArmRef.current.rotation.x,
        lShoulderX,
        lerpSpeed
      );
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(
        leftArmRef.current.rotation.z,
        lShoulderZ,
        lerpSpeed
      );
      rightArmRef.current.rotation.x = THREE.MathUtils.lerp(
        rightArmRef.current.rotation.x,
        rShoulderX,
        lerpSpeed
      );
      rightArmRef.current.rotation.z = THREE.MathUtils.lerp(
        rightArmRef.current.rotation.z,
        rShoulderZ,
        lerpSpeed
      );
      leftForearmRef.current.rotation.x = THREE.MathUtils.lerp(
        leftForearmRef.current.rotation.x,
        lElbowX,
        lerpSpeed
      );
      rightForearmRef.current.rotation.x = THREE.MathUtils.lerp(
        rightForearmRef.current.rotation.x,
        rElbowX,
        lerpSpeed
      );
    }
  });

  const skinColor = '#c88a60';
  const kurtaColor = '#f4efe6';
  const vestColor = '#8c2f23';
  const trouserColor = '#334155';
  const shoeColor = '#3f2312';
  const hairColor = '#1e1b18';

  return (
    <group ref={rootRef} position={position} rotation={rotation}>
      {/* Articulated Lower Body / Legs */}
      <group position={[0, 0.88, 0]}>
        {/* Left Leg */}
        <group ref={leftHipRef} position={[-0.11, 0, 0]}>
          {/* Thigh */}
          <mesh castShadow position={[0, -0.2, 0]}>
            <cylinderGeometry args={[0.082, 0.072, 0.42, 14]} />
            <meshStandardMaterial color={trouserColor} roughness={0.85} />
          </mesh>
          {/* Knee + Shin + Shoe */}
          <group ref={leftKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow position={[0, -0.2, 0]}>
              <cylinderGeometry args={[0.068, 0.056, 0.4, 14]} />
              <meshStandardMaterial color={trouserColor} roughness={0.85} />
            </mesh>
            <mesh castShadow position={[0, -0.42, 0.04]}>
              <boxGeometry args={[0.1, 0.06, 0.2]} />
              <meshStandardMaterial color={shoeColor} roughness={0.7} />
            </mesh>
          </group>
        </group>

        {/* Right Leg */}
        <group ref={rightHipRef} position={[0.11, 0, 0]}>
          <mesh castShadow position={[0, -0.2, 0]}>
            <cylinderGeometry args={[0.082, 0.072, 0.42, 14]} />
            <meshStandardMaterial color={trouserColor} roughness={0.85} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow position={[0, -0.2, 0]}>
              <cylinderGeometry args={[0.068, 0.056, 0.4, 14]} />
              <meshStandardMaterial color={trouserColor} roughness={0.85} />
            </mesh>
            <mesh castShadow position={[0, -0.42, 0.04]}>
              <boxGeometry args={[0.1, 0.06, 0.2]} />
              <meshStandardMaterial color={shoeColor} roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Torso (Kurta + Nehru Vest) */}
      <group ref={torsoRef} position={[0, 1.05, 0]}>
        <mesh castShadow receiveShadow position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.24, 0.27, 0.62, 20]} />
          <meshStandardMaterial color={kurtaColor} roughness={0.8} />
        </mesh>

        <mesh castShadow receiveShadow position={[0, 0.16, 0.008]}>
          <cylinderGeometry args={[0.248, 0.275, 0.56, 20, 1, false, -2.4, 4.8]} />
          <meshStandardMaterial color={vestColor} roughness={0.75} />
        </mesh>

        <mesh position={[0, 0.47, 0]}>
          <cylinderGeometry args={[0.11, 0.125, 0.07, 16]} />
          <meshStandardMaterial color={kurtaColor} roughness={0.75} />
        </mesh>

        <mesh position={[0.11, 0.28, 0.23]} rotation={[0, 0, -0.15]}>
          <boxGeometry args={[0.055, 0.035, 0.015]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>

        <mesh castShadow position={[0, 0.54, 0]}>
          <cylinderGeometry args={[0.075, 0.085, 0.14, 16]} />
          <meshStandardMaterial color={skinColor} roughness={0.65} />
        </mesh>

        {/* Head Group */}
        <group ref={headGroupRef} position={[0, 0.72, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.175, 28, 28]} />
            <meshStandardMaterial color={skinColor} roughness={0.6} />
          </mesh>

          <mesh castShadow position={[0, 0.055, -0.015]}>
            <sphereGeometry args={[0.18, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color={hairColor} roughness={0.85} />
          </mesh>
          <mesh position={[-0.165, 0.01, -0.01]}>
            <boxGeometry args={[0.025, 0.08, 0.05]} />
            <meshStandardMaterial color={hairColor} roughness={0.85} />
          </mesh>
          <mesh position={[0.165, 0.01, -0.01]}>
            <boxGeometry args={[0.025, 0.08, 0.05]} />
            <meshStandardMaterial color={hairColor} roughness={0.85} />
          </mesh>

          <mesh position={[-0.175, -0.01, 0]}>
            <sphereGeometry args={[0.032, 12, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.65} />
          </mesh>
          <mesh position={[0.175, -0.01, 0]}>
            <sphereGeometry args={[0.032, 12, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.65} />
          </mesh>

          <mesh position={[-0.062, 0.055, 0.155]} rotation={[0, 0, 0.08]}>
            <boxGeometry args={[0.052, 0.014, 0.015]} />
            <meshStandardMaterial color={hairColor} roughness={0.8} />
          </mesh>
          <mesh position={[0.062, 0.055, 0.155]} rotation={[0, 0, -0.08]}>
            <boxGeometry args={[0.052, 0.014, 0.015]} />
            <meshStandardMaterial color={hairColor} roughness={0.8} />
          </mesh>

          <group position={[-0.062, 0.02, 0.15]}>
            <mesh>
              <sphereGeometry args={[0.024, 14, 14]} />
              <meshStandardMaterial color="#ffffff" roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, 0.016]}>
              <sphereGeometry args={[0.012, 12, 12]} />
              <meshStandardMaterial color="#1c140e" roughness={0.2} />
            </mesh>
            <mesh ref={leftEyelidRef} position={[0, 0.014, 0.012]}>
              <boxGeometry args={[0.052, 0.04, 0.03]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
          </group>

          <group position={[0.062, 0.02, 0.15]}>
            <mesh>
              <sphereGeometry args={[0.024, 14, 14]} />
              <meshStandardMaterial color="#ffffff" roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, 0.016]}>
              <sphereGeometry args={[0.012, 12, 12]} />
              <meshStandardMaterial color="#1c140e" roughness={0.2} />
            </mesh>
            <mesh ref={rightEyelidRef} position={[0, 0.014, 0.012]}>
              <boxGeometry args={[0.052, 0.04, 0.03]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
          </group>

          <mesh position={[0, -0.012, 0.178]} rotation={[0.2, 0, 0]}>
            <coneGeometry args={[0.02, 0.05, 12]} />
            <meshStandardMaterial color="#bd7e54" roughness={0.6} />
          </mesh>

          <mesh position={[-0.026, -0.046, 0.165]} rotation={[0, 0, 0.18]}>
            <boxGeometry args={[0.052, 0.016, 0.018]} />
            <meshStandardMaterial color={hairColor} roughness={0.85} />
          </mesh>
          <mesh position={[0.026, -0.046, 0.165]} rotation={[0, 0, -0.18]}>
            <boxGeometry args={[0.052, 0.016, 0.018]} />
            <meshStandardMaterial color={hairColor} roughness={0.85} />
          </mesh>

          <mesh ref={mouthInnerRef} position={[0, -0.068, 0.156]} scale={[1, 0.2, 1]}>
            <boxGeometry args={[0.058, 0.028, 0.015]} />
            <meshStandardMaterial color="#4a1818" roughness={0.6} />
          </mesh>
          <mesh ref={lowerLipRef} position={[0, -0.072, 0.162]}>
            <boxGeometry args={[0.062, 0.014, 0.016]} />
            <meshStandardMaterial color="#a66146" roughness={0.55} />
          </mesh>
        </group>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.29, 0.39, 0]}>
          <mesh castShadow position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.06, 0.052, 0.28, 14]} />
            <meshStandardMaterial color={kurtaColor} roughness={0.8} />
          </mesh>
          <group ref={leftForearmRef} position={[0, -0.28, 0]}>
            <mesh castShadow position={[0, -0.12, 0]}>
              <cylinderGeometry args={[0.05, 0.042, 0.24, 14]} />
              <meshStandardMaterial color={kurtaColor} roughness={0.8} />
            </mesh>
            <mesh castShadow position={[0, -0.26, 0.01]}>
              <sphereGeometry args={[0.048, 14, 14]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
          </group>
        </group>

        {/* Right Arm (with Carry Bag when fetching) */}
        <group ref={rightArmRef} position={[0.29, 0.39, 0]}>
          <mesh castShadow position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.06, 0.052, 0.28, 14]} />
            <meshStandardMaterial color={kurtaColor} roughness={0.8} />
          </mesh>
          <group ref={rightForearmRef} position={[0, -0.28, 0]}>
            <mesh castShadow position={[0, -0.12, 0]}>
              <cylinderGeometry args={[0.05, 0.042, 0.24, 14]} />
              <meshStandardMaterial color={kurtaColor} roughness={0.8} />
            </mesh>
            <mesh castShadow position={[0, -0.26, 0.01]}>
              <sphereGeometry args={[0.048, 14, 14]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
            {holdingProduct && fetchTask && (
              <group position={[0, -0.3, 0.06]}>
                <IndianProductMesh productId={fetchTask.productId} scale={0.78} />
              </group>
            )}
          </group>
        </group>
      </group>
    </group>
  );
};
