import * as THREE from 'three';
import type { ProductHotspot, ShopMetadata, ShopkeeperMetadata } from '../types';

export type RaycastTarget =
  | {
      kind: 'product';
      meshName: string;
      product: ProductHotspot;
    }
  | {
      kind: 'shopkeeper';
      meshName: string;
      shopkeeper: ShopkeeperMetadata;
    };

const GENERIC_PRODUCT_PREFIXES = ['S_', 'R_', 'Fridge_', 'FreezerItems_', 'Stand_', 'CrateTop_', 'CounterBottle_'];

export class InteractionManager {
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private root: THREE.Object3D | null = null;
  private metadata: ShopMetadata | null = null;

  private hoveredMesh: THREE.Mesh | null = null;
  private originalMaterial: THREE.Material | THREE.Material[] | null = null;
  private highlightMaterial: THREE.Material | THREE.Material[] | null = null;

  constructor() {
    this.raycaster.far = 4.5;
  }

  setTarget(root: THREE.Object3D | null, metadata: ShopMetadata | null): void {
    this.clearHighlight();
    this.root = root;
    this.metadata = metadata;
  }

  checkShopkeeperProximity(cameraPosition: THREE.Vector3): boolean {
    if (!this.metadata?.shopkeeper) return false;
    const sk = this.metadata.shopkeeper;
    const dx = cameraPosition.x - sk.position.x;
    const dz = cameraPosition.z - sk.position.z;
    const radius = sk.interactionRadiusM || 2.4;
    return Math.hypot(dx, dz) <= radius;
  }

  updateHover(
    camera: THREE.Camera,
    ndcX = 0,
    ndcY = 0,
  ): RaycastTarget | null {
    if (!this.root) {
      this.clearHighlight();
      return null;
    }

    this.pointerNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const hits = this.raycaster.intersectObject(this.root, true);

    for (const hit of hits) {
      if (!(hit.object instanceof THREE.Mesh) || !hit.object.visible) continue;
      if (hit.distance > 4.2) break;

      const resolved = this.resolveInteractiveMesh(hit.object);
      if (resolved) {
        this.applyHighlight(hit.object);
        return resolved;
      }

      // Stop rays from selecting products behind opaque walls/shelves/counters
      const name = hit.object.name;
      if (
        name.startsWith('Wall') ||
        name.startsWith('Floor') ||
        name.startsWith('Ceiling') ||
        name.startsWith('WallShelf_') ||
        name.startsWith('Rack_') ||
        name.startsWith('BillingCounter_')
      ) {
        break;
      }
    }

    this.clearHighlight();
    return null;
  }

  private resolveInteractiveMesh(mesh: THREE.Mesh): RaycastTarget | null {
    const namesToCheck: string[] = [];
    let cur: THREE.Object3D | null = mesh;
    while (cur && cur !== this.root) {
      if (cur.name) namesToCheck.push(cur.name);
      cur = cur.parent;
    }

    for (const n of namesToCheck) {
      if (n.startsWith('Shopkeeper') && this.metadata?.shopkeeper) {
        return {
          kind: 'shopkeeper',
          meshName: mesh.name || n,
          shopkeeper: this.metadata.shopkeeper,
        };
      }
    }

    const products = this.metadata?.products ?? [];
    // Sort longest prefix first so specific fixture IDs match unambiguously
    const sorted = [...products].sort((a, b) => b.meshPrefix.length - a.meshPrefix.length);

    for (const n of namesToCheck) {
      for (const prod of sorted) {
        if (n.startsWith(prod.meshPrefix)) {
          return {
            kind: 'product',
            meshName: n,
            product: prod,
          };
        }
      }
    }

    // Fallback for any product node not matched to a specific catalog prefix
    for (const n of namesToCheck) {
      if (GENERIC_PRODUCT_PREFIXES.some((p) => n.startsWith(p))) {
        return {
          kind: 'product',
          meshName: n,
          product: {
            id: n,
            fixtureId: 'shop',
            fixtureName: 'Grocery Display Shelf',
            meshPrefix: n,
            shape: 'grocery',
            name: 'Packaged Grocery Item',
            category: 'Grocery',
            description: 'Grocery item visible in your uploaded shop photographs.',
            price: null,
            priceNote: 'Price not listed in store photos — ask the shopkeeper at the counter.',
            thumbnailDataUrl: null,
          },
        };
      }
    }

    return null;
  }

  private applyHighlight(mesh: THREE.Mesh): void {
    if (this.hoveredMesh === mesh) return;
    this.clearHighlight();

    const mat = mesh.material;
    const cloneWithHighlight = (m: THREE.Material): THREE.Material => {
      const cloned = m.clone();
      if (cloned instanceof THREE.MeshStandardMaterial) {
        cloned.emissive = new THREE.Color('#38BDF8');
        cloned.emissiveIntensity = 0.28;
      }
      return cloned;
    };

    this.originalMaterial = mat;
    this.highlightMaterial = Array.isArray(mat) ? mat.map(cloneWithHighlight) : cloneWithHighlight(mat);
    mesh.material = this.highlightMaterial;
    this.hoveredMesh = mesh;
  }

  clearHighlight(): void {
    if (this.hoveredMesh && this.originalMaterial) {
      this.hoveredMesh.material = this.originalMaterial;
    }
    if (this.highlightMaterial) {
      const mats = Array.isArray(this.highlightMaterial) ? this.highlightMaterial : [this.highlightMaterial];
      for (const m of mats) {
        m.dispose();
      }
    }
    this.hoveredMesh = null;
    this.originalMaterial = null;
    this.highlightMaterial = null;
  }

  dispose(): void {
    this.clearHighlight();
    this.root = null;
    this.metadata = null;
  }
}
