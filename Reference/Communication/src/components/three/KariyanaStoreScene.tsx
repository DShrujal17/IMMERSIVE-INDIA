'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Text, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import { ShopkeeperAvatar } from './ShopkeeperAvatar';
import { IndianProductMesh } from './IndianProductMesh';
import { useShopStore } from '@/store/useShopStore';

interface ObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// Store interior walkable bounds & solid obstacle AABBs (customer cannot pass through)
const WALK_BOUNDS = {
  minX: -4.35,
  maxX: 3.45, // Keeps clear of the right-wall dairy refrigerator
  minZ: -5.95, // Keeps clear of the back wall counter
  maxZ: 4.1, // Entrance doorway threshold
};

const CUSTOMER_RADIUS = 0.42;

const OBSTACLES: ObstacleBox[] = [
  // Left foreground wooden produce bin
  { minX: -3.8, maxX: -1.3, minZ: 1.15, maxZ: 2.55 },
  // Center Gondola Aisle 1
  { minX: -1.8, maxX: -0.7, minZ: -3.1, maxZ: 0.4 },
  // Center Gondola Aisle 2
  { minX: 0.3, maxX: 1.4, minZ: -4.15, maxZ: -0.85 },
  // Shopkeeper's reception desk + Ramesh Ji area (right foreground)
  { minX: 1.15, maxX: 3.55, minZ: 0.55, maxZ: 2.35 },
  // Left entrance brick pillar + open glass door
  { minX: -4.9, maxX: -2.45, minZ: 3.1, maxZ: 5.0 },
  // Right entrance brick pillar + open glass door
  { minX: 2.45, maxX: 4.9, minZ: 3.1, maxZ: 5.0 },
];

function isBlocked(x: number, z: number): boolean {
  if (
    x < WALK_BOUNDS.minX ||
    x > WALK_BOUNDS.maxX ||
    z < WALK_BOUNDS.minZ ||
    z > WALK_BOUNDS.maxZ
  ) {
    return true;
  }

  for (const box of OBSTACLES) {
    if (
      x + CUSTOMER_RADIUS > box.minX &&
      x - CUSTOMER_RADIUS < box.maxX &&
      z + CUSTOMER_RADIUS > box.minZ &&
      z - CUSTOMER_RADIUS < box.maxZ
    ) {
      return true;
    }
  }
  return false;
}

interface FirstPersonControllerProps {
  resetSignal: number;
}

/**
 * First-person eye-level customer controller:
 * - WASD / Arrow keys to walk smoothly with subtle natural head-bob
 * - Click & drag (or touch drag) on the 3D scene to look around
 * - Axis-separated collision sliding against walls, shelves, and reception desk
 * - Ignores keyboard input while typing in the chat input
 */
const FirstPersonController: React.FC<FirstPersonControllerProps> = ({
  resetSignal,
}) => {
  const { camera, gl } = useThree();
  const keysRef = useRef<Record<string, boolean>>({});
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const yawRef = useRef(0.08);
  const pitchRef = useRef(-0.04);
  const bobPhaseRef = useRef(0);

  const EYE_HEIGHT = 1.65;

  // Initialize & reset camera pose
  useEffect(() => {
    camera.position.set(0.15, EYE_HEIGHT, 3.85);
    yawRef.current = 0.04;
    pitchRef.current = -0.04;
    const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
  }, [camera, resetSignal]);

  // Keyboard listeners (WASD / Arrow keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      keysRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };
    const onBlur = () => {
      keysRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Mouse / touch drag to look around
  useEffect(() => {
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      isDraggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };

      yawRef.current += dx * 0.0042;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current + dy * 0.0035,
        -0.55,
        0.55
      );
    };
    const onPointerUp = () => {
      isDraggingRef.current = false;
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    // Apply smooth look rotation
    const euler = new THREE.Euler(pitchRef.current, yawRef.current, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);

    // Compute horizontal movement vector from keys
    const keys = keysRef.current;
    const forwardInput =
      (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) -
      (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const strafeInput =
      (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
      (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

    if (forwardInput !== 0 || strafeInput !== 0) {
      const speed = 2.65 * dt;
      const forwardX = -Math.sin(yawRef.current);
      const forwardZ = -Math.cos(yawRef.current);
      const rightX = Math.cos(yawRef.current);
      const rightZ = -Math.sin(yawRef.current);

      let moveX = forwardX * forwardInput + rightX * strafeInput;
      let moveZ = forwardZ * forwardInput + rightZ * strafeInput;
      const len = Math.hypot(moveX, moveZ) || 1;
      moveX = (moveX / len) * speed;
      moveZ = (moveZ / len) * speed;

      // Axis-separated sliding collision
      const nextX = camera.position.x + moveX;
      if (!isBlocked(nextX, camera.position.z)) {
        camera.position.x = nextX;
      }

      const nextZ = camera.position.z + moveZ;
      if (!isBlocked(camera.position.x, nextZ)) {
        camera.position.z = nextZ;
      }

      // Subtle natural walking head-bob
      bobPhaseRef.current += dt * 9.5;
      camera.position.y = EYE_HEIGHT + Math.sin(bobPhaseRef.current) * 0.028;
    } else {
      bobPhaseRef.current = 0;
      camera.position.y = THREE.MathUtils.lerp(
        camera.position.y,
        EYE_HEIGHT,
        Math.min(1, dt * 10)
      );
    }
  });

  return null;
};

function createProductLabelTexture(
  bgColor: string,
  accentColor: string,
  brandText: string,
  subText: string,
  textColor = '#ffffff'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 256, 46);
  ctx.fillRect(0, 214, 256, 42);

  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(16, 62, 224, 134);

  ctx.fillStyle = textColor;
  ctx.font = 'bold 33px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandText, 128, 114, 214);

  ctx.font = 'bold 21px sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(subText, 128, 160, 214);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('INDIA • FRESH STOCK', 128, 235);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createUpiQrTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  // Blue standee background
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 256, 320);

  // Header text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('UPI • SCAN & PAY', 128, 34);

  // White QR card
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(36, 54, 184, 184);

  // Deterministic QR code modules
  ctx.fillStyle = '#111827';
  const cell = 10;
  const startX = 48;
  const startY = 66;
  const grid = 16;

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const inTL = r < 4 && c < 4;
      const inTR = r < 4 && c >= grid - 4;
      const inBL = r >= grid - 4 && c < 4;
      if (inTL || inTR || inBL) {
        const isBorder =
          (inTL && (r === 0 || r === 3 || c === 0 || c === 3)) ||
          (inTR && (r === 0 || r === 3 || c === grid - 4 || c === grid - 1)) ||
          (inBL && (r === grid - 4 || r === grid - 1 || c === 0 || c === 3));
        const isCenter =
          (inTL && r >= 1 && r <= 2 && c >= 1 && c <= 2) ||
          (inTR && r >= 1 && r <= 2 && c >= grid - 3 && c <= grid - 2) ||
          (inBL && r >= grid - 3 && r <= grid - 2 && c >= 1 && c <= 2);
        if (isBorder || isCenter) {
          ctx.fillRect(startX + c * cell, startY + r * cell, cell, cell);
        }
      } else if (((r * 7 + c * 13 + r * c) % 3) === 0) {
        ctx.fillRect(startX + c * cell, startY + r * cell, cell - 1, cell - 1);
      }
    }
  }

  // Footer
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('SHREE GANESH KARIYANA', 128, 272);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '12px sans-serif';
  ctx.fillText('Paytm • PhonePe • GPay', 128, 296);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTerrazzoFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ded7cc';
  ctx.fillRect(0, 0, 512, 512);

  const specks = ['#9ca3af', '#b45309', '#78716c', '#f5f5f4', '#a8a29e'];
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = specks[i % specks.length];
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * 512;
    const py = Math.abs(y) * 512;
    const r = 1 + (i % 3);
    ctx.fillRect(px, py, r, r);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodGrainTexture(base = '#8b5a2b', grain = '#6f431d'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = grain;
  for (let x = 0; x < 256; x += 18) {
    ctx.fillRect(x, 0, 3, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const GONDOLA_PRODUCT_IDS_1 = [1, 3, 4, 6, 15, 16, 17, 23, 24, 25, 26];
const GONDOLA_PRODUCT_IDS_2 = [7, 8, 9, 10, 11, 18, 19, 20, 21, 22];

function CenterGondolaAisle({
  position,
  length = 3.2,
  productIds = GONDOLA_PRODUCT_IDS_1,
}: {
  position: [number, number, number];
  length?: number;
  productIds?: number[];
}) {
  const shelfHeights = [0.14, 0.56, 0.98, 1.4];
  const cols = 7;
  const colSpacing = (length - 0.4) / (cols - 1);

  return (
    <group position={position}>
      <mesh castShadow receiveShadow position={[0, 0.85, 0]}>
        <boxGeometry args={[0.12, 1.7, length]} />
        <meshStandardMaterial color="#1f2937" roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh receiveShadow position={[0, 0.06, 0]}>
        <boxGeometry args={[0.92, 0.12, length]} />
        <meshStandardMaterial color="#111827" roughness={0.7} />
      </mesh>

      {[-1, 1].map((side) => (
        <group key={side}>
          {shelfHeights.map((y, rowIdx) => (
            <group key={y} position={[side * 0.25, y, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[0.38, 0.035, length]} />
                <meshStandardMaterial color="#27272a" roughness={0.55} />
              </mesh>
              <mesh position={[side * 0.195, 0, 0]}>
                <boxGeometry args={[0.01, 0.025, length]} />
                <meshStandardMaterial color="#facc15" roughness={0.4} />
              </mesh>

              {Array.from({ length: cols }).map((_, colIdx) => {
                const z = -length / 2 + 0.2 + colIdx * colSpacing;
                const prodId =
                  productIds[
                    (rowIdx * 2 + colIdx + (side > 0 ? 3 : 0)) % productIds.length
                  ];
                const rotY = side > 0 ? Math.PI / 2 : -Math.PI / 2;

                return (
                  <IndianProductMesh
                    key={colIdx}
                    productId={prodId}
                    position={[0, 0.02, z]}
                    rotation={[0, rotY, 0]}
                    scale={0.92}
                  />
                );
              })}
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

function ProduceDisplayBin({
  position,
  woodTex,
}: {
  position: [number, number, number];
  woodTex: THREE.CanvasTexture;
}) {
  const produceBins = [
    { x: -0.75, z: 0.24, color: '#dc2626', r: 0.075 },
    { x: 0, z: 0.24, color: '#16a34a', r: 0.075 },
    { x: 0.75, z: 0.24, color: '#f97316', r: 0.078 },
    { x: -0.75, z: -0.24, color: '#b45309', r: 0.075 },
    { x: 0, z: -0.24, color: '#9f1239', r: 0.072 },
    { x: 0.75, z: -0.24, color: '#facc15', r: 0.08 },
  ];

  return (
    <group position={position} rotation={[0, 0.08, 0]}>
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <boxGeometry args={[2.35, 0.84, 1.15]} />
        <meshStandardMaterial map={woodTex} roughness={0.75} />
      </mesh>
      <group position={[0, 0.88, 0]} rotation={[0.16, 0, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.4, 0.12, 1.2]} />
          <meshStandardMaterial map={woodTex} roughness={0.7} />
        </mesh>

        {produceBins.map((bin, bIdx) => (
          <group key={bIdx} position={[bin.x, 0.08, bin.z]}>
            {[-0.18, -0.06, 0.06, 0.18].map((ox, i) =>
              [-0.1, 0, 0.1].map((oz, j) => (
                <mesh
                  key={`${i}-${j}`}
                  castShadow
                  position={[ox, ((i + j) % 2) * 0.05 + 0.03, oz]}
                >
                  <sphereGeometry args={[bin.r, 10, 10]} />
                  <meshStandardMaterial color={bin.color} roughness={0.5} />
                </mesh>
              ))
            )}
          </group>
        ))}
      </group>
    </group>
  );
}

const DAIRY_IDS = [2, 12, 13, 14];

function DairyRefrigeratorWall({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh castShadow receiveShadow position={[0, 1.45, 0]}>
        <boxGeometry args={[0.9, 2.9, 5.2]} />
        <meshStandardMaterial color="#374151" roughness={0.5} metalness={0.3} />
      </mesh>

      <mesh position={[-0.41, 1.42, 0]}>
        <boxGeometry args={[0.04, 2.4, 4.9]} />
        <meshStandardMaterial
          color="#f8fafc"
          emissive="#e0f2fe"
          emissiveIntensity={0.45}
        />
      </mesh>

      {[0.55, 1.05, 1.55, 2.05].map((y, rIdx) => (
        <group key={y} position={[-0.25, y, 0]}>
          <mesh>
            <boxGeometry args={[0.35, 0.03, 4.8]} />
            <meshStandardMaterial color="#cbd5e1" />
          </mesh>
          {Array.from({ length: 12 }).map((_, cIdx) => {
            const z = -2.2 + cIdx * 0.4;
            const prodId = DAIRY_IDS[(rIdx + cIdx) % DAIRY_IDS.length];
            return (
              <IndianProductMesh
                key={cIdx}
                productId={prodId}
                position={[-0.08, 0.015, z]}
                rotation={[0, -Math.PI / 2, 0]}
                scale={0.95}
              />
            );
          })}
        </group>
      ))}

      {/* Clear Glass Doors (depthWrite=false so dairy products inside stay visible) */}
      {[-2.0, -1.0, 0, 1.0, 2.0].map((z) => (
        <group key={z} position={[-0.46, 1.42, z]}>
          <mesh>
            <boxGeometry args={[0.02, 2.45, 0.96]} />
            <meshPhysicalMaterial
              color="#bae6fd"
              transparent
              opacity={0.16}
              depthWrite={false}
              roughness={0.05}
            />
          </mesh>
          <mesh position={[0, 0, 0.48]}>
            <boxGeometry args={[0.04, 2.48, 0.04]} />
            <meshStandardMaterial color="#111827" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Displays confirmed products on the reception table until payment;
 * once paid, packs all products into a single carry bag and hands it to the customer.
 */
function DeskItemsAndBag() {
  const tableItems = useShopStore((s) => s.tableItems);
  const bagState = useShopStore((s) => s.bagState);
  const setBagState = useShopStore((s) => s.setBagState);
  const bagRef = useRef<THREE.Group>(null);
  const handoverElapsedRef = useRef(0);

  useEffect(() => {
    if (bagState === 'handed_over') {
      handoverElapsedRef.current = 0;
    }
  }, [bagState]);

  useFrame((_, delta) => {
    if (!bagRef.current || bagState !== 'handed_over') return;
    handoverElapsedRef.current += delta;
    bagRef.current.position.z = THREE.MathUtils.lerp(
      bagRef.current.position.z,
      0.48,
      Math.min(1, delta * 4)
    );
    bagRef.current.position.y = THREE.MathUtils.lerp(
      bagRef.current.position.y,
      1.14,
      Math.min(1, delta * 4)
    );
    if (handoverElapsedRef.current > 2.4) {
      setBagState('none');
    }
  });

  return (
    <>
      {/* Unpaid products arranged neatly in clear front-left desk slots */}
      {bagState !== 'handed_over' &&
        tableItems.slice(-6).map((prodId, idx) => {
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const xOffset = -0.68 + col * 0.35;
          const zOffset = 0.08 + row * 0.24;
          return (
            <IndianProductMesh
              key={`${prodId}-${idx}`}
              productId={prodId}
              position={[xOffset, 1.05, zOffset]}
              scale={0.78}
            />
          );
        })}

      {/* Single carry bag created upon payment and handed over */}
      {bagState === 'handed_over' && (
        <group ref={bagRef} position={[0.02, 1.06, 0.12]}>
          <mesh castShadow position={[0, 0.14, 0]}>
            <boxGeometry args={[0.28, 0.28, 0.18]} />
            <meshStandardMaterial color="#d97706" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <torusGeometry args={[0.065, 0.011, 8, 16, Math.PI]} />
            <meshStandardMaterial color="#92400e" roughness={0.75} />
          </mesh>
        </group>
      )}
    </>
  );
}

function StoreInterior() {
  const floorTex = useMemo(() => createTerrazzoFloorTexture(), []);
  const woodTex = useMemo(() => createWoodGrainTexture(), []);
  const upiQrTex = useMemo(() => createUpiQrTexture(), []);
  const backTextures = useMemo(
    () => [
      createProductLabelTexture('#c2410c', '#f59e0b', 'AASHIRVAAD', 'ATTA 5kg'),
      createProductLabelTexture('#7f1d1d', '#eab308', 'INDIA GATE', 'BASMATI'),
      createProductLabelTexture('#18181b', '#d97706', 'TATA TEA', 'GOLD'),
      createProductLabelTexture('#b91c1c', '#fbbf24', 'MDH', 'MASALA'),
    ],
    []
  );

  return (
    <group>
      {/* Polished Terrazzo Store Floor */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -1.5]}>
        <planeGeometry args={[12, 16]} />
        <meshStandardMaterial map={floorTex} roughness={0.35} />
      </mesh>

      {/* Dark Entrance Mat inside double doors */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 3.65]}>
        <planeGeometry args={[4.4, 1.35]} />
        <meshStandardMaterial color="#27272a" roughness={0.95} />
      </mesh>

      {/* Sidewalk outside entrance */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 5.5]}>
        <planeGeometry args={[14, 3]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
      </mesh>

      {/* Outdoor Sky Backdrop properly rotated parallel to the left windows */}
      <mesh position={[-7.5, 2.5, -1.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[16, 8]} />
        <meshBasicMaterial color="#bae6fd" />
      </mesh>

      {/* Dark Industrial Open Ceiling */}
      <mesh position={[0, 4.35, -1.5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[12, 16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.9} />
      </mesh>

      {/* Linear Suspended LED Tube Lights across ceiling */}
      {[2.5, 0.5, -1.5, -3.5, -5.5].map((z) => (
        <mesh key={z} position={[0, 3.95, z]}>
          <boxGeometry args={[5.4, 0.05, 0.07]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#fffbeb"
            emissiveIntensity={2.0}
          />
        </mesh>
      ))}

      {/* Back Forest-Green Accent Wall */}
      <mesh receiveShadow position={[0, 2.2, -7.2]}>
        <boxGeometry args={[10.5, 4.5, 0.2]} />
        <meshStandardMaterial color="#1b4332" roughness={0.85} />
      </mesh>

      {/* Back Wall Wooden Counter & Display Shelves */}
      <mesh receiveShadow position={[0, 0.5, -6.75]}>
        <boxGeometry args={[8.5, 1.0, 0.7]} />
        <meshStandardMaterial map={woodTex} roughness={0.7} />
      </mesh>
      {[1.6, 2.25].map((y, rIdx) => (
        <group key={y} position={[0, y, -6.9]}>
          <mesh castShadow>
            <boxGeometry args={[6.4, 0.05, 0.35]} />
            <meshStandardMaterial map={woodTex} roughness={0.7} />
          </mesh>
          {[-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4].map((x, idx) => (
            <mesh key={x} castShadow position={[x, 0.2, 0]}>
              <boxGeometry args={[0.35, 0.36, 0.24]} />
              <meshStandardMaterial
                map={backTextures[(idx + rIdx) % backTextures.length]}
                roughness={0.65}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Store Signboard on Back Green Wall */}
      <group position={[0, 3.25, -7.02]}>
        <RoundedBox args={[4.8, 0.62, 0.08]} radius={0.04} castShadow>
          <meshStandardMaterial color="#7f1d1d" roughness={0.45} />
        </RoundedBox>
        <Text
          position={[0, 0.05, 0.05]}
          fontSize={0.24}
          color="#fde047"
          anchorX="center"
          anchorY="middle"
          fontWeight={700}
        >
          SHREE GANESH KARIYANA STORE
        </Text>
        <Text
          position={[0, -0.18, 0.05]}
          fontSize={0.1}
          color="#fef3c7"
          anchorX="center"
          anchorY="middle"
        >
          AUTHENTIC INDIAN GROCERIES • ATTA • DAL • RICE • DAIRY • SPICES
        </Text>
      </group>

      {/* Right Wall */}
      <mesh receiveShadow position={[4.9, 2.2, -1.5]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[12, 4.5, 0.2]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.85} />
      </mesh>

      {/* Left Wall with Large Glass Windows */}
      <group position={[-4.9, 0, -1.5]}>
        <mesh receiveShadow position={[0, 0.55, 0]}>
          <boxGeometry args={[0.2, 1.1, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>
        {[-4, -2, 0, 2, 4].map((z) => (
          <mesh key={z} position={[0, 2.2, z]}>
            <boxGeometry args={[0.14, 2.4, 0.08]} />
            <meshStandardMaterial color="#18181b" roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 3.85, 0]}>
          <boxGeometry args={[0.22, 0.9, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>
      </group>

      {/* Entrance Brick Pillars & Open Black-Framed Glass Double Doors */}
      <mesh castShadow receiveShadow position={[-4.1, 2.2, 4.4]}>
        <boxGeometry args={[1.6, 4.4, 0.35]} />
        <meshStandardMaterial color="#9a4a3a" roughness={0.85} />
      </mesh>
      <mesh castShadow receiveShadow position={[4.1, 2.2, 4.4]}>
        <boxGeometry args={[1.6, 4.4, 0.35]} />
        <meshStandardMaterial color="#9a4a3a" roughness={0.85} />
      </mesh>
      <group position={[-3.25, 1.6, 4.4]} rotation={[0, 1.15, 0]}>
        <mesh position={[0.55, 0, 0]}>
          <boxGeometry args={[1.1, 3.1, 0.04]} />
          <meshPhysicalMaterial
            color="#e0f2fe"
            transparent
            opacity={0.2}
            depthWrite={false}
            roughness={0.1}
          />
        </mesh>
        <mesh position={[0.03, 0, 0]}>
          <boxGeometry args={[0.06, 3.1, 0.06]} />
          <meshStandardMaterial color="#18181b" />
        </mesh>
        <mesh position={[1.07, 0, 0]}>
          <boxGeometry args={[0.06, 3.1, 0.06]} />
          <meshStandardMaterial color="#18181b" />
        </mesh>
      </group>
      <group position={[3.25, 1.6, 4.4]} rotation={[0, -1.15, 0]}>
        <mesh position={[-0.55, 0, 0]}>
          <boxGeometry args={[1.1, 3.1, 0.04]} />
          <meshPhysicalMaterial
            color="#e0f2fe"
            transparent
            opacity={0.2}
            depthWrite={false}
            roughness={0.1}
          />
        </mesh>
        <mesh position={[-0.03, 0, 0]}>
          <boxGeometry args={[0.06, 3.1, 0.06]} />
          <meshStandardMaterial color="#18181b" />
        </mesh>
        <mesh position={[-1.07, 0, 0]}>
          <boxGeometry args={[0.06, 3.1, 0.06]} />
          <meshStandardMaterial color="#18181b" />
        </mesh>
      </group>

      {/* Left Foreground: Fresh Indian Produce Bin */}
      <ProduceDisplayBin position={[-2.55, 0, 1.85]} woodTex={woodTex} />

      {/* Center Store Aisles: Indian Grocery Gondola Racks */}
      <CenterGondolaAisle
        position={[-1.25, 0, -1.35]}
        length={3.3}
        productIds={GONDOLA_PRODUCT_IDS_1}
      />
      <CenterGondolaAisle
        position={[0.85, 0, -2.5]}
        length={3.1}
        productIds={GONDOLA_PRODUCT_IDS_2}
      />

      {/* Right Wall: Illuminated Amul Dairy & Beverage Cooler */}
      <DairyRefrigeratorWall position={[4.35, 0, -2.6]} />

      {/* Right Foreground: Shopkeeper's Wooden Desk */}
      <group position={[2.25, 0, 1.65]} rotation={[0, -0.45, 0]}>
        <RoundedBox
          args={[1.9, 1.0, 0.85]}
          radius={0.03}
          castShadow
          receiveShadow
          position={[0, 0.5, 0]}
        >
          <meshStandardMaterial map={woodTex} roughness={0.65} />
        </RoundedBox>
        <RoundedBox
          args={[2.0, 0.06, 0.94]}
          radius={0.02}
          castShadow
          receiveShadow
          position={[0, 1.02, 0]}
        >
          <meshStandardMaterial color="#a16236" roughness={0.45} />
        </RoundedBox>

        {/* POS Billing Monitor (positioned back-left so product slots stay clear) */}
        <group position={[-0.68, 1.05, -0.24]}>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.04, 0.08, 0.16, 12]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
          <mesh castShadow position={[0, 0.28, 0]} rotation={[-0.15, 0, 0]}>
            <boxGeometry args={[0.42, 0.28, 0.03]} />
            <meshStandardMaterial color="#0f172a" roughness={0.4} />
          </mesh>
        </group>

        {/* UPI QR Standee with realistic QR Code */}
        <group position={[0.48, 1.15, -0.14]} rotation={[-0.2, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.18, 0.23, 0.025]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.014]}>
            <planeGeometry args={[0.165, 0.215]} />
            <meshStandardMaterial map={upiQrTex} roughness={0.35} />
          </mesh>
        </group>

        {/* Small Potted Plant on Desk */}
        <group position={[0.78, 1.05, -0.15]}>
          <mesh castShadow position={[0, 0.09, 0]}>
            <cylinderGeometry args={[0.1, 0.08, 0.18, 14]} />
            <meshStandardMaterial color="#d97706" roughness={0.7} />
          </mesh>
          <mesh castShadow position={[0, 0.24, 0]}>
            <sphereGeometry args={[0.15, 12, 12]} />
            <meshStandardMaterial color="#16a34a" roughness={0.75} />
          </mesh>
        </group>

        {/* Unpaid products on desk & single carry bag handed over after payment */}
        <DeskItemsAndBag />
      </group>
    </group>
  );
}

export const KariyanaStoreScene: React.FC = () => {
  const resetCounterRef = useRef(0);
  const [resetSignal, setResetSignal] = React.useState(0);

  const handleResetCamera = () => {
    resetCounterRef.current += 1;
    setResetSignal(resetCounterRef.current);
  };

  return (
    <div className="relative h-full w-full select-none">
      <Canvas
        shadows
        camera={{ position: [0.15, 1.65, 3.85], fov: 55, near: 0.1, far: 60 }}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      >
        <color attach="background" args={['#dbeafe']} />

        {/* Bright Natural + Indoor Store Lighting */}
        <hemisphereLight args={['#ffffff', '#78350f', 0.8]} />
        <ambientLight intensity={0.55} color="#fffbeb" />
        <directionalLight
          castShadow
          position={[-6, 6, 4]}
          intensity={1.35}
          color="#fffbeb"
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <pointLight position={[0, 3.6, 1.5]} intensity={0.95} color="#ffffff" distance={12} />
        <pointLight position={[0, 3.6, -2.5]} intensity={0.95} color="#fffbeb" distance={12} />
        <pointLight position={[2.2, 2.8, 1.5]} intensity={0.85} color="#fef3c7" distance={7} />

        <StoreInterior />
        <ShopkeeperAvatar position={[2.55, 0, 1.05]} rotation={[0, -0.45, 0]} />

        <FirstPersonController resetSignal={resetSignal} />
      </Canvas>

      {/* Top-Left Store Badge & Camera Reset */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto rounded-full border border-white/15 bg-slate-950/65 px-3.5 py-1.5 text-xs font-medium text-amber-100 backdrop-blur-md shadow-lg">
          🛒 Shree Ganesh Kariyana Store • WASD / Arrows to walk • Drag to look
        </div>
        <button
          type="button"
          onClick={handleResetCamera}
          title="Reset to entrance"
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/65 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition hover:bg-slate-900/85"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset View</span>
        </button>
      </div>
    </div>
  );
};
