import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import type { EntranceSpawn, RoomBounds, ShopCollider } from '../types';

export interface JoystickVector {
  x: number; // -1 (left) to +1 (right)
  y: number; // -1 (backward) to +1 (forward)
}

export class FirstPersonController {
  readonly controls: PointerLockControls;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private colliders: ShopCollider[];
  private bounds: RoomBounds;
  private spawn: EntranceSpawn;
  private eyeHeight: number;
  private enabled = false;

  private readonly playerRadius = 0.27;
  private readonly walkSpeed = 2.35;
  private readonly sprintSpeed = 3.9;
  private readonly keys = new Set<string>();
  private joystickInput: JoystickVector = { x: 0, y: 0 };

  private activeTouchId: number | null = null;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly moveVec = new THREE.Vector3();

  private onLockChangeCb?: (locked: boolean) => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options: {
      colliders: ShopCollider[];
      bounds: RoomBounds;
      spawn: EntranceSpawn;
      eyeHeight?: number;
      onLockChange?: (locked: boolean) => void;
    },
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.colliders = options.colliders;
    this.bounds = options.bounds;
    this.spawn = options.spawn;
    this.eyeHeight = options.eyeHeight ?? options.spawn.y ?? 1.65;
    this.onLockChangeCb = options.onLockChange;

    this.controls = new PointerLockControls(camera, domElement);
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(22);
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(158);
    this.controls.pointerSpeed = 0.9;

    this.controls.addEventListener('lock', () => {
      this.onLockChangeCb?.(true);
    });
    this.controls.addEventListener('unlock', () => {
      this.keys.clear();
      this.onLockChangeCb?.(false);
    });

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    domElement.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    domElement.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    domElement.addEventListener('touchend', this.handleTouchEnd, { passive: true });
    domElement.addEventListener('touchcancel', this.handleTouchEnd, { passive: true });
  }

  get isLocked(): boolean {
    return this.controls.isLocked;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.joystickInput = { x: 0, y: 0 };
      if (this.controls.isLocked) {
        this.controls.unlock();
      }
    }
  }

  lock(): void {
    if (!this.enabled) return;
    try {
      this.controls.lock();
    } catch {
      // Browser may reject pointer lock if not triggered by direct gesture
    }
  }

  unlock(): void {
    if (this.controls.isLocked) {
      this.controls.unlock();
    }
  }

  setNavigationData(bounds: RoomBounds, colliders: ShopCollider[], spawn: EntranceSpawn): void {
    this.bounds = bounds;
    this.colliders = colliders;
    this.spawn = spawn;
  }

  setEyeHeight(heightM: number): void {
    const maxAllowed = Math.max(1.3, this.bounds.ceilingY - 0.35);
    this.eyeHeight = THREE.MathUtils.clamp(heightM, 1.15, Math.min(1.95, maxAllowed));
    if (this.enabled) {
      this.camera.position.y = this.eyeHeight;
    }
  }

  setJoystickInput(vec: JoystickVector): void {
    this.joystickInput = vec;
  }

  resetToEntrance(): void {
    const clampedY = THREE.MathUtils.clamp(
      this.eyeHeight,
      this.bounds.floorY + 0.5,
      Math.max(1.4, this.bounds.ceilingY - 0.3),
    );
    const yawRad = THREE.MathUtils.degToRad(this.spawn.yawDeg ?? 0);
    this.lookEuler.set(-0.04, yawRad, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.lookEuler);
    this.camera.position.set(this.spawn.x, clampedY, this.spawn.z);
    const resolved = this.resolveCollisions(this.spawn.x, this.spawn.z);
    this.camera.position.set(resolved.x, clampedY, resolved.z);
  }

  update(dtSeconds: number): boolean {
    if (!this.enabled) return false;
    const dt = Math.min(dtSeconds, 0.05);

    let forwardInput = 0;
    let rightInput = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forwardInput += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forwardInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rightInput += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rightInput -= 1;

    forwardInput += this.joystickInput.y;
    rightInput += this.joystickInput.x;

    this.camera.position.y = THREE.MathUtils.clamp(
      this.eyeHeight,
      this.bounds.floorY + 0.5,
      Math.max(1.4, this.bounds.ceilingY - 0.25),
    );

    if (Math.abs(forwardInput) < 0.01 && Math.abs(rightInput) < 0.01) {
      return false;
    }

    this.forwardVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.forwardVec.y = 0;
    if (this.forwardVec.lengthSq() > 1e-6) {
      this.forwardVec.normalize();
    } else {
      this.forwardVec.set(0, 0, -1);
    }
    this.rightVec.crossVectors(this.forwardVec, THREE.Object3D.DEFAULT_UP).normalize();

    this.moveVec
      .set(0, 0, 0)
      .addScaledVector(this.forwardVec, forwardInput)
      .addScaledVector(this.rightVec, rightInput);
    if (this.moveVec.lengthSq() > 1) {
      this.moveVec.normalize();
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = sprinting ? this.sprintSpeed : this.walkSpeed;
    const stepX = this.moveVec.x * speed * dt;
    const stepZ = this.moveVec.z * speed * dt;

    const curX = this.camera.position.x;
    const curZ = this.camera.position.z;

    // Slide along walls/shelves smoothly by resolving full step, then axis-separated steps
    let next = this.resolveCollisions(curX + stepX, curZ + stepZ);
    const movedDistSq = (next.x - curX) ** 2 + (next.z - curZ) ** 2;
    if (movedDistSq < 1e-6) {
      const tryX = this.resolveCollisions(curX + stepX, curZ);
      const tryZ = this.resolveCollisions(curX, curZ + stepZ);
      next = Math.abs(tryX.x - curX) >= Math.abs(tryZ.z - curZ) ? tryX : tryZ;
    }

    this.camera.position.x = next.x;
    this.camera.position.z = next.z;
    return true;
  }

  private resolveCollisions(targetX: number, targetZ: number): { x: number; z: number } {
    const r = this.playerRadius;
    const wallPad = Math.max(0.08, r * 0.45);
    let x = THREE.MathUtils.clamp(targetX, this.bounds.minX + wallPad, this.bounds.maxX - wallPad);
    let z = THREE.MathUtils.clamp(targetZ, this.bounds.minZ + wallPad, this.bounds.maxZ - wallPad);

    for (let pass = 0; pass < 3; pass++) {
      for (const col of this.colliders) {
        if (col.maxY < 0.25 || col.minY > this.eyeHeight + 0.15) continue;

        const c = Math.cos(col.rotationYRad);
        const s = Math.sin(col.rotationYRad);
        const dx = x - col.centerX;
        const dz = z - col.centerZ;

        // World offset -> collider local coordinates (matching glTF R_y(rotationYRad))
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;

        const cx = THREE.MathUtils.clamp(lx, -col.halfW, col.halfW);
        const cz = THREE.MathUtils.clamp(lz, -col.halfD, col.halfD);
        const ox = lx - cx;
        const oz = lz - cz;
        const distSq = ox * ox + oz * oz;

        if (distSq >= r * r) continue;

        let pushLx = 0;
        let pushLz = 0;

        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = r - dist;
          pushLx = (ox / dist) * overlap;
          pushLz = (oz / dist) * overlap;
        } else {
          // Player center ended up inside OBB: push out along shallowest axis
          const penX = col.halfW - Math.abs(lx) + r;
          const penZ = col.halfD - Math.abs(lz) + r;
          if (penX < penZ) {
            pushLx = lx >= 0 ? penX : -penX;
          } else {
            pushLz = lz >= 0 ? penZ : -penZ;
          }
        }

        // Collider local push -> world offset
        x += pushLx * c + pushLz * s;
        z += -pushLx * s + pushLz * c;
      }

      x = THREE.MathUtils.clamp(x, this.bounds.minX + wallPad, this.bounds.maxX - wallPad);
      z = THREE.MathUtils.clamp(z, this.bounds.minZ + wallPad, this.bounds.maxZ - wallPad);
    }

    return { x, z };
  }

  private handleKeyDown = (ev: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (
      ev.code === 'ArrowUp' ||
      ev.code === 'ArrowDown' ||
      ev.code === 'ArrowLeft' ||
      ev.code === 'ArrowRight' ||
      ev.code === 'Space'
    ) {
      const target = ev.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (!inInput) ev.preventDefault();
    }
    this.keys.add(ev.code);
  };

  private handleKeyUp = (ev: KeyboardEvent): void => {
    this.keys.delete(ev.code);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.joystickInput = { x: 0, y: 0 };
  };

  private handleTouchStart = (ev: TouchEvent): void => {
    if (!this.enabled || this.activeTouchId !== null || ev.touches.length === 0) return;
    const t = ev.touches[0];
    this.activeTouchId = t.identifier;
    this.lastTouchX = t.clientX;
    this.lastTouchY = t.clientY;
  };

  private handleTouchMove = (ev: TouchEvent): void => {
    if (!this.enabled || this.activeTouchId === null) return;
    for (let i = 0; i < ev.touches.length; i++) {
      const t = ev.touches[i];
      if (t.identifier !== this.activeTouchId) continue;
      const dx = t.clientX - this.lastTouchX;
      const dy = t.clientY - this.lastTouchY;
      this.lastTouchX = t.clientX;
      this.lastTouchY = t.clientY;

      this.lookEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.lookEuler.y -= dx * 0.0045;
      this.lookEuler.x = THREE.MathUtils.clamp(
        this.lookEuler.x - dy * 0.0038,
        THREE.MathUtils.degToRad(-65),
        THREE.MathUtils.degToRad(65),
      );
      this.camera.quaternion.setFromEuler(this.lookEuler);
      break;
    }
  };

  private handleTouchEnd = (ev: TouchEvent): void => {
    if (this.activeTouchId === null) return;
    let stillActive = false;
    for (let i = 0; i < ev.touches.length; i++) {
      if (ev.touches[i].identifier === this.activeTouchId) {
        stillActive = true;
        break;
      }
    }
    if (!stillActive) {
      this.activeTouchId = null;
    }
  };

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.domElement.removeEventListener('touchstart', this.handleTouchStart);
    this.domElement.removeEventListener('touchmove', this.handleTouchMove);
    this.domElement.removeEventListener('touchend', this.handleTouchEnd);
    this.domElement.removeEventListener('touchcancel', this.handleTouchEnd);
    this.controls.dispose();
  }
}
