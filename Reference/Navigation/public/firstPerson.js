/**
 * Immersive India — First-Person Customer Mode Controller
 * Realistic eye-height walking inside Shree Ganesh Kirana Store with:
 *   - W/A/S/D & Arrow movement (smooth acceleration/deceleration, subtle head bob)
 *   - Mouse look (Pointer Lock on click + drag fallback so it works everywhere)
 *   - ESC releases mouse lock cleanly
 *   - Exact AABB collision detection matching shree_ganesh_kirana_store.glb
 *   - Billing counter arrival & distance detection
 */
import * as THREE from "three";

export const EYE_HEIGHT = 1.62;
const WALK_SPEED = 2.15;
const BODY_RADIUS = 0.28;
const MOUSE_SENS = 0.0022;

// Shop entrance start position looking straight down the main center aisle toward counter
export const ENTRANCE_POS = new THREE.Vector3(0.0, EYE_HEIGHT, 5.25);

// Exact obstacle AABBs measured from output/shree_ganesh_kirana_store.glb [minX, maxX, minZ, maxZ]
const OBSTACLES = [
  // Central double-sided gondola racks
  [-1.41, -0.63, -2.55, 1.15],
  [0.53, 1.31, -2.55, 1.15],
  // Billing counter (with overhang)
  [0.78, 2.98, 2.90, 4.02],
  // Back-left beverage cooler
  [-2.98, -1.62, -5.0, -4.12],
  // Left wall shelves
  [-3.05, -2.42, -4.2, 4.10],
  // Right wall shelves
  [2.42, 3.05, -4.2, 1.85],
  // Back wall shelves
  [-1.62, 2.98, -5.0, -4.38],
  // Doorway grain sacks (left interior entrance)
  [-1.88, -1.05, 3.68, 4.68],
  // Front wall left & right pillars around entrance doorway
  [-3.6, -1.96, 4.82, 5.36],
  [1.96, 3.6, 4.82, 5.36],
];

// Counter interaction trigger zone (customer standing in front of billing counter)
export const COUNTER_CENTER = new THREE.Vector3(1.62, 0.0, 3.45);
export const COUNTER_TRIGGER_DIST = 2.45;

export class FirstPersonController {
  constructor(camera, domElement, callbacks = {}) {
    this.camera = camera;
    this.dom = domElement;
    this.onLockChange = callbacks.onLockChange || (() => {});
    this.onCounterEnter = callbacks.onCounterEnter || (() => {});
    this.onCounterExit = callbacks.onCounterExit || (() => {});

    this.enabled = false;
    this.locked = false;
    this.dragging = false;
    this.lastMouse = { x: 0, y: 0 };

    this.yaw = 0.0;   // 0 = looking along -Z (into shop)
    this.pitch = -0.04;
    this.pos = ENTRANCE_POS.clone();
    this.vel = new THREE.Vector3();
    this.keys = new Set();
    this.bobPhase = 0;
    this.atCounter = false;

    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._move = new THREE.Vector3();
    this._euler = new THREE.Euler(0, 0, 0, "YXZ");

    this._bindEvents();
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (!this.enabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.dom;
      this.onLockChange(this.locked);
    });

    this.dom.addEventListener("mousedown", (e) => {
      if (!this.enabled || e.button !== 0) return;
      this.dragging = true;
      this.lastMouse.x = e.clientX;
      this.lastMouse.y = e.clientY;
    });

    window.addEventListener("mouseup", () => {
      this.dragging = false;
    });

    window.addEventListener("mousemove", (e) => {
      if (!this.enabled) return;
      if (this.locked) {
        this.yaw -= e.movementX * MOUSE_SENS;
        this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - e.movementY * MOUSE_SENS));
      } else if (this.dragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse.x = e.clientX;
        this.lastMouse.y = e.clientY;
        this.yaw -= dx * MOUSE_SENS * 1.4;
        this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch - dy * MOUSE_SENS * 1.4));
      }
    });
  }

  requestPointerLock() {
    if (!this.enabled) return;
    try {
      this.dom.requestPointerLock?.();
    } catch (_) {}
  }

  releasePointerLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.keys.clear();
      this.dragging = false;
      this.releasePointerLock();
    } else {
      this.applyToCamera();
    }
  }

  resetToEntrance() {
    this.pos.copy(ENTRANCE_POS);
    this.vel.set(0, 0, 0);
    this.yaw = 0.0;
    this.pitch = -0.04;
    this.bobPhase = 0;
    this.atCounter = false;
    this.applyToCamera();
  }

  _collides(nx, nz) {
    // Keep customer inside shop walls (except through the open entrance doorway)
    if (nz < -4.22 || nz > 7.2) return true;
    if (nz < 4.95) {
      if (nx < -2.68 || nx > 2.68) return true;
    } else {
      if (nx < -5.2 || nx > 5.2) return true;
    }

    for (const [minX, maxX, minZ, maxZ] of OBSTACLES) {
      if (
        nx + BODY_RADIUS > minX &&
        nx - BODY_RADIUS < maxX &&
        nz + BODY_RADIUS > minZ &&
        nz - BODY_RADIUS < maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  applyToCamera(bobOffset = 0) {
    this.camera.position.set(this.pos.x, this.pos.y + bobOffset, this.pos.z);
    this._euler.set(this.pitch, this.yaw, 0, "YXZ");
    this.camera.quaternion.setFromEuler(this._euler);
  }

  update(dt) {
    if (!this.enabled) return;
    const d = Math.min(dt, 0.05);

    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this._move.set(0, 0, 0);
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) this._move.add(this._fwd);
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) this._move.sub(this._fwd);
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) this._move.add(this._right);
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) this._move.sub(this._right);

    const moving = this._move.lengthSq() > 0.001;
    if (moving) this._move.normalize().multiplyScalar(WALK_SPEED);

    const smooth = Math.min(1, d * 10);
    this.vel.lerp(this._move, smooth);

    // Axis-separated sliding collision
    const nx = this.pos.x + this.vel.x * d;
    if (!this._collides(nx, this.pos.z)) {
      this.pos.x = nx;
    } else {
      this.vel.x = 0;
    }

    const nz = this.pos.z + this.vel.z * d;
    if (!this._collides(this.pos.x, nz)) {
      this.pos.z = nz;
    } else {
      this.vel.z = 0;
    }

    const speed = Math.hypot(this.vel.x, this.vel.z);
    let bob = 0;
    if (speed > 0.15) {
      this.bobPhase += d * (speed * 4.4);
      bob = Math.sin(this.bobPhase) * 0.024 * Math.min(1, speed / WALK_SPEED);
    }

    this.applyToCamera(bob);

    // Detect arrival / departure at billing counter
    const dist = Math.hypot(this.pos.x - COUNTER_CENTER.x, this.pos.z - COUNTER_CENTER.z);
    const inFront = this.pos.z >= 3.92 && dist <= COUNTER_TRIGGER_DIST;
    if (inFront && !this.atCounter) {
      this.atCounter = true;
      this.onCounterEnter(this.pos);
    } else if (!inFront && this.atCounter && dist > COUNTER_TRIGGER_DIST + 0.55) {
      this.atCounter = false;
      this.onCounterExit();
    }
  }
}
