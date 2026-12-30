import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RoomBounds, ShopCollider } from '../types';

export interface LoadedShopModel {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  hasCeiling: boolean;
  fallbackBounds: RoomBounds;
  fallbackColliders: ShopCollider[];
}

const SOLID_FIXTURE_PREFIXES = [
  'WallShelf_',
  'Rack_',
  'BillingCounter_',
  'Refrigerator_',
  'Freezer_',
  'DisplayStand_',
  'CrateStack_',
  'Shopkeeper',
];

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

function deriveFallbackLayout(root: THREE.Group): {
  bounds: RoomBounds;
  colliders: ShopCollider[];
} {
  root.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(root);
  const bounds: RoomBounds = {
    minX: Number.isFinite(fullBox.min.x) ? fullBox.min.x : -3.5,
    maxX: Number.isFinite(fullBox.max.x) ? fullBox.max.x : 3.5,
    minZ: Number.isFinite(fullBox.min.z) ? fullBox.min.z : -4.0,
    maxZ: Number.isFinite(fullBox.max.z) ? fullBox.max.z : 4.0,
    floorY: 0,
    ceilingY: Number.isFinite(fullBox.max.y) ? Math.max(2.6, fullBox.max.y) : 3.1,
  };

  const colliders: ShopCollider[] = [];
  const tempBox = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  root.traverse((obj) => {
    const matched = SOLID_FIXTURE_PREFIXES.some((prefix) => obj.name.startsWith(prefix));
    if (!matched) return;
    if (obj instanceof THREE.Mesh || obj.children.length > 0) {
      tempBox.setFromObject(obj);
      if (tempBox.isEmpty()) return;
      tempBox.getCenter(center);
      tempBox.getSize(size);
      if (size.y < 0.35 || size.x < 0.1 || size.z < 0.1) return;
      colliders.push({
        id: obj.name,
        label: obj.name,
        category: obj.name.startsWith('Shopkeeper') ? 'shopkeeper' : 'fixture',
        centerX: center.x,
        centerZ: center.z,
        halfW: Math.max(0.15, size.x * 0.5),
        halfD: Math.max(0.15, size.z * 0.5),
        rotationYRad: 0,
        minY: Math.max(0, tempBox.min.y),
        maxY: tempBox.max.y,
      });
    }
  });

  return { bounds, colliders };
}

export async function loadShopGlb(
  modelUrl: string,
  onProgress?: (pct: number | null) => void,
): Promise<LoadedShopModel> {
  const loader = new GLTFLoader();

  const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
    loader.load(
      modelUrl,
      (loaded) => resolve(loaded),
      (evt) => {
        if (!onProgress) return;
        if (evt.lengthComputable && evt.total > 0) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        } else {
          onProgress(null);
        }
      },
      (err) => reject(err),
    );
  });

  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(root);
  // Keep Blender floor-surface coordinate y = 0 intact; only align legacy ungrounded models.
  if (initialBox.min.y > 0.25 || initialBox.min.y < -0.5) {
    root.position.y -= initialBox.min.y;
    root.updateMatrixWorld(true);
  }

  let hasCeiling = false;
  root.traverse((obj) => {
    if (obj.name === 'Ceiling') {
      hasCeiling = true;
    }
    if (obj instanceof THREE.Light) {
      obj.intensity = Math.min(Math.max(0.55, obj.intensity * 0.028), 2.1);
      obj.castShadow = false;
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat instanceof THREE.MeshStandardMaterial && mat.transparent && mat.opacity < 0.9) {
          mat.depthWrite = false;
        }
      }
    }
  });

  let mixer: THREE.AnimationMixer | null = null;
  if (gltf.animations && gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(root);
    const clip = gltf.animations.find((c) => c.name.toLowerCase().includes('idle')) ?? gltf.animations[0];
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
  }

  const { bounds: fallbackBounds, colliders: fallbackColliders } = deriveFallbackLayout(root);

  return {
    root,
    mixer,
    hasCeiling,
    fallbackBounds,
    fallbackColliders,
  };
}
