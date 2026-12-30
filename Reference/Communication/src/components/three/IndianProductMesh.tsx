'use client';

import React, { useMemo } from 'react';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';

export interface ProductVisualSpec {
  id: number;
  brand: string;
  title: string;
  weight: string;
  bg: string;
  accent: string;
  textColor?: string;
  shape: 'sack' | 'pouch' | 'box' | 'flatbox' | 'bottle' | 'tin' | 'jar';
  /** Real-world relative dimensions [width, height, depth] in meters */
  size: [number, number, number];
  capColor?: string;
}

export const PRODUCT_VISUALS: ProductVisualSpec[] = [
  {
    id: 1,
    brand: 'AASHIRVAAD',
    title: 'SHUDH CHAKKI ATTA',
    weight: '5 kg',
    bg: '#c2410c',
    accent: '#f59e0b',
    shape: 'sack',
    size: [0.32, 0.42, 0.2],
  },
  {
    id: 2,
    brand: 'AMUL',
    title: 'TAAZA MILK',
    weight: '500 ml',
    bg: '#1d4ed8',
    accent: '#ffffff',
    shape: 'box',
    size: [0.1, 0.2, 0.08],
  },
  {
    id: 3,
    brand: 'INDIA GATE',
    title: 'BASMATI RICE',
    weight: '1 kg',
    bg: '#7f1d1d',
    accent: '#eab308',
    shape: 'sack',
    size: [0.22, 0.34, 0.14],
  },
  {
    id: 4,
    brand: 'DAAWAT',
    title: 'ROZANA BASMATI',
    weight: '1 kg',
    bg: '#14532d',
    accent: '#facc15',
    shape: 'sack',
    size: [0.22, 0.33, 0.14],
  },
  {
    id: 5,
    brand: 'FORTUNE',
    title: 'CHAKKI ATTA',
    weight: '5 kg',
    bg: '#b45309',
    accent: '#dc2626',
    shape: 'sack',
    size: [0.32, 0.42, 0.2],
  },
  {
    id: 6,
    brand: 'RAJDHANI',
    title: 'BESAN',
    weight: '500 g',
    bg: '#eab308',
    accent: '#b91c1c',
    textColor: '#451a03',
    shape: 'pouch',
    size: [0.16, 0.26, 0.09],
  },
  {
    id: 7,
    brand: 'TATA SAMPANN',
    title: 'TOOR DAL',
    weight: '1 kg',
    bg: '#ea580c',
    accent: '#fef08a',
    shape: 'pouch',
    size: [0.18, 0.27, 0.1],
  },
  {
    id: 8,
    brand: 'TATA SAMPANN',
    title: 'MOONG DAL',
    weight: '1 kg',
    bg: '#16a34a',
    accent: '#fef08a',
    shape: 'pouch',
    size: [0.18, 0.27, 0.1],
  },
  {
    id: 9,
    brand: 'RAJMA',
    title: 'CHITRA',
    weight: '1 kg',
    bg: '#9f1239',
    accent: '#fde68a',
    shape: 'pouch',
    size: [0.18, 0.27, 0.1],
  },
  {
    id: 10,
    brand: 'FORTUNE',
    title: 'SUNLITE OIL',
    weight: '1 L',
    bg: '#facc15',
    accent: '#15803d',
    textColor: '#422006',
    shape: 'bottle',
    size: [0.11, 0.29, 0.11],
    capColor: '#15803d',
  },
  {
    id: 11,
    brand: 'DHARA',
    title: 'MUSTARD OIL',
    weight: '1 L',
    bg: '#ca8a04',
    accent: '#991b1b',
    shape: 'bottle',
    size: [0.11, 0.29, 0.11],
    capColor: '#dc2626',
  },
  {
    id: 12,
    brand: 'AMUL',
    title: 'PURE GHEE',
    weight: '500 ml',
    bg: '#dc2626',
    accent: '#facc15',
    shape: 'tin',
    size: [0.13, 0.19, 0.13],
    capColor: '#facc15',
  },
  {
    id: 13,
    brand: 'AMUL',
    title: 'PASTEURISED BUTTER',
    weight: '100 g',
    bg: '#facc15',
    accent: '#dc2626',
    textColor: '#7f1d1d',
    shape: 'flatbox',
    size: [0.15, 0.065, 0.09],
  },
  {
    id: 14,
    brand: 'MOTHER DAIRY',
    title: 'FRESH PANEER',
    weight: '200 g',
    bg: '#0284c7',
    accent: '#ffffff',
    shape: 'flatbox',
    size: [0.14, 0.075, 0.1],
  },
  {
    id: 15,
    brand: 'PARLE-G',
    title: 'GOLD BISCUITS',
    weight: '200 g',
    bg: '#facc15',
    accent: '#dc2626',
    textColor: '#7f1d1d',
    shape: 'flatbox',
    size: [0.21, 0.1, 0.08],
  },
  {
    id: 16,
    brand: 'GOOD DAY',
    title: 'CASHEW COOKIES',
    weight: '200 g',
    bg: '#1e3a8a',
    accent: '#f59e0b',
    shape: 'flatbox',
    size: [0.22, 0.1, 0.08],
  },
  {
    id: 17,
    brand: "HALDIRAM'S",
    title: 'ALOO BHUJIA',
    weight: '200 g',
    bg: '#ea580c',
    accent: '#facc15',
    shape: 'pouch',
    size: [0.18, 0.25, 0.09],
  },
  {
    id: 18,
    brand: 'TATA TEA',
    title: 'GOLD',
    weight: '250 g',
    bg: '#18181b',
    accent: '#d97706',
    shape: 'box',
    size: [0.15, 0.23, 0.09],
  },
  {
    id: 19,
    brand: 'NESCAFE',
    title: 'CLASSIC COFFEE',
    weight: '50 g',
    bg: '#451a03',
    accent: '#dc2626',
    shape: 'jar',
    size: [0.1, 0.17, 0.1],
    capColor: '#dc2626',
  },
  {
    id: 20,
    brand: 'MDH',
    title: 'GARAM MASALA',
    weight: '100 g',
    bg: '#b91c1c',
    accent: '#fbbf24',
    shape: 'box',
    size: [0.12, 0.18, 0.06],
  },
  {
    id: 21,
    brand: 'EVEREST',
    title: 'HALDI POWDER',
    weight: '100 g',
    bg: '#d97706',
    accent: '#7c2d12',
    shape: 'box',
    size: [0.12, 0.18, 0.06],
  },
  {
    id: 22,
    brand: 'TATA',
    title: 'IODIZED SALT',
    weight: '1 kg',
    bg: '#1d4ed8',
    accent: '#ffffff',
    shape: 'pouch',
    size: [0.18, 0.26, 0.09],
  },
  {
    id: 23,
    brand: 'DETTOL',
    title: 'ORIGINAL SOAP 3x',
    weight: '225 g',
    bg: '#15803d',
    accent: '#ffffff',
    shape: 'flatbox',
    size: [0.22, 0.095, 0.08],
  },
  {
    id: 24,
    brand: 'COLGATE',
    title: 'STRONG TEETH',
    weight: '100 g',
    bg: '#dc2626',
    accent: '#ffffff',
    shape: 'flatbox',
    size: [0.22, 0.06, 0.05],
  },
  {
    id: 25,
    brand: 'SURF EXCEL',
    title: 'EASY WASH',
    weight: '1 kg',
    bg: '#1e40af',
    accent: '#ea580c',
    shape: 'pouch',
    size: [0.21, 0.29, 0.1],
  },
  {
    id: 26,
    brand: 'VIM',
    title: 'DISHWASH GEL',
    weight: '500 ml',
    bg: '#facc15',
    accent: '#15803d',
    textColor: '#14532d',
    shape: 'bottle',
    size: [0.1, 0.24, 0.08],
    capColor: '#15803d',
  },
];

const textureCache = new Map<number, THREE.CanvasTexture>();

function getProductTexture(spec: ProductVisualSpec): THREE.CanvasTexture {
  const existing = textureCache.get(spec.id);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base packaging color
  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, 256, 256);

  // Top & bottom brand accent bands
  ctx.fillStyle = spec.accent;
  ctx.fillRect(0, 0, 256, 44);
  ctx.fillRect(0, 212, 256, 44);

  // Subtle center label panel
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(14, 58, 228, 138);

  // Green Veg Mark (Indian FSSAI style)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(20, 12, 22, 22);
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 12, 22, 22);
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(31, 23, 6, 0, Math.PI * 2);
  ctx.fill();

  // Brand name
  ctx.fillStyle = spec.textColor ?? '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.brand, 128, 102, 212);

  // Product title
  ctx.font = 'bold 19px sans-serif';
  ctx.fillStyle = spec.textColor ?? '#fef08a';
  ctx.fillText(spec.title, 128, 146, 212);

  // Net weight pill
  ctx.fillStyle = '#111827';
  ctx.fillRect(78, 168, 100, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(spec.weight, 128, 180);

  // Bottom bar
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('AUTHENTIC INDIAN GROCERY', 128, 235);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(spec.id, texture);
  return texture;
}

export function getProductVisual(productId: number): ProductVisualSpec {
  return PRODUCT_VISUALS.find((p) => p.id === productId) ?? PRODUCT_VISUALS[0];
}

interface IndianProductMeshProps {
  productId: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

/**
 * Renders a realistic 3D Indian grocery product with accurate proportions,
 * shape (sack, pouch, bottle, tin, jar, box), and branded packaging label.
 */
export const IndianProductMesh: React.FC<IndianProductMeshProps> = ({
  productId,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const spec = getProductVisual(productId);
  const texture = useMemo(() => getProductTexture(spec), [spec]);
  const [w, h, d] = spec.size;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {spec.shape === 'sack' && (
        <RoundedBox args={[w, h, d]} radius={0.04} castShadow position={[0, h / 2, 0]}>
          <meshStandardMaterial map={texture} roughness={0.85} />
        </RoundedBox>
      )}

      {spec.shape === 'pouch' && (
        <RoundedBox args={[w, h, d]} radius={0.025} castShadow position={[0, h / 2, 0]}>
          <meshStandardMaterial map={texture} roughness={0.45} />
        </RoundedBox>
      )}

      {(spec.shape === 'box' || spec.shape === 'flatbox') && (
        <mesh castShadow position={[0, h / 2, 0]}>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial map={texture} roughness={0.55} />
        </mesh>
      )}

      {spec.shape === 'bottle' && (
        <group>
          <mesh castShadow position={[0, (h * 0.82) / 2, 0]}>
            <cylinderGeometry args={[w * 0.44, w * 0.48, h * 0.82, 16]} />
            <meshStandardMaterial map={texture} roughness={0.3} />
          </mesh>
          <mesh castShadow position={[0, h * 0.88, 0]}>
            <cylinderGeometry args={[w * 0.18, w * 0.34, h * 0.14, 14]} />
            <meshStandardMaterial color={spec.bg} roughness={0.3} />
          </mesh>
          <mesh position={[0, h * 0.96, 0]}>
            <cylinderGeometry args={[w * 0.2, w * 0.2, h * 0.08, 12]} />
            <meshStandardMaterial color={spec.capColor ?? '#dc2626'} roughness={0.4} />
          </mesh>
        </group>
      )}

      {spec.shape === 'tin' && (
        <group>
          <mesh castShadow position={[0, h / 2, 0]}>
            <cylinderGeometry args={[w * 0.5, w * 0.5, h, 18]} />
            <meshStandardMaterial map={texture} metalness={0.35} roughness={0.35} />
          </mesh>
          <mesh position={[0, h + 0.01, 0]}>
            <cylinderGeometry args={[w * 0.48, w * 0.48, 0.02, 18]} />
            <meshStandardMaterial color={spec.capColor ?? '#facc15'} metalness={0.4} roughness={0.3} />
          </mesh>
        </group>
      )}

      {spec.shape === 'jar' && (
        <group>
          <mesh castShadow position={[0, (h * 0.86) / 2, 0]}>
            <cylinderGeometry args={[w * 0.48, w * 0.48, h * 0.86, 16]} />
            <meshStandardMaterial map={texture} roughness={0.25} />
          </mesh>
          <mesh position={[0, h * 0.92, 0]}>
            <cylinderGeometry args={[w * 0.44, w * 0.44, h * 0.14, 16]} />
            <meshStandardMaterial color={spec.capColor ?? '#dc2626'} roughness={0.4} />
          </mesh>
        </group>
      )}
    </group>
  );
};
