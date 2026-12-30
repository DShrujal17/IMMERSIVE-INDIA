/**
 * Immersive India — Single-Trip Multi-Product 3D Shopkeeper Retrieval Engine
 *
 * Key upgrades:
 *   - ONE COMPLETE TRIP per customer request (leaves counter ONCE, visits ALL
 *     requested shelves in optimal aisle order, returns to counter ONCE!)
 *   - Real 3D Shopping Basket carried naturally when collecting multiple items
 *   - Smart corridor routing between aisles around both central gondola racks
 *   - Mid-trip append support ("Also bring me one Sprite") without duplicate trips
 *   - Exact stock deduction only when physically placed on the billing counter
 *   - Smooth customer eye contact & welcoming wave at the counter
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const COUNTER_TOP_Y = 0.96;
const WALK_SPEED = 1.22;
const TURN_SPEED = 4.8;

const HOME_POS = new THREE.Vector3(1.52, 0.0, 2.28);
const HOME_YAW = 0.0;

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * Math.min(1, t);
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function makeLabelTexture(item) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = item.color || "#e6c35c";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = item.accent || "#b52025";
  ctx.fillRect(0, 0, 256, 46);
  ctx.fillRect(0, 214, 256, 42);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText((item.brand || "").toUpperCase(), 128, 30);

  const lightBg = ["#f6f6f8", "#f4efe4", "#f0e8d6", "#f4c430", "#f2b824", "#f7c600"].includes(item.color);
  ctx.fillStyle = lightBg ? "#1a1a1a" : "#ffffff";
  ctx.font = "bold 34px Segoe UI, sans-serif";
  const lines = (item.label || item.name).split("\n");
  const startY = lines.length === 1 ? 138 : 118;
  lines.forEach((ln, i) => ctx.fillText(ln, 128, startY + i * 42));
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px Segoe UI, sans-serif";
  ctx.fillText(item.variant || "", 128, 241);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildShoppingBasket() {
  const g = new THREE.Group();
  g.name = "ShoppingBasket3D";
  const maroon = new THREE.MeshStandardMaterial({ color: 0x8d1f24, roughness: 0.42, metalness: 0.15 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.32, metalness: 0.65 });

  // Base
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.02, 0.28), maroon);
  base.position.y = -0.11;
  base.castShadow = true;
  g.add(base);

  // 4 Walls
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, 0.02), maroon);
  front.position.set(0, -0.01, 0.14);
  const back = front.clone();
  back.position.z = -0.14;
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.20, 0.28), maroon);
  left.position.set(-0.20, -0.01, 0);
  const right = left.clone();
  right.position.x = 0.20;
  g.add(front, back, left, right);

  // Gold top rim
  const rimF = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.024, 0.032), gold);
  rimF.position.set(0, 0.09, 0.145);
  const rimB = rimF.clone();
  rimB.position.z = -0.145;
  const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.30), gold);
  rimL.position.set(-0.205, 0.09, 0);
  const rimR = rimL.clone();
  rimR.position.x = 0.205;
  g.add(rimF, rimB, rimL, rimR);

  // Arched carry handle
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 8, 20, Math.PI), gold);
  handle.position.set(0, 0.09, 0);
  g.add(handle);

  g.visible = false;
  return g;
}

function getAisleZone(x, z) {
  if (z < -2.65) return "back";
  if (x < -1.45) return "left";
  if (x > 1.35) return "right";
  return "front";
}

function routeBetween(fromPos, toPos) {
  const fz = getAisleZone(fromPos.x, fromPos.z);
  const tz = getAisleZone(toPos.x, toPos.z);
  const pts = [];

  if (fz === tz) {
    pts.push(toPos.clone());
    return pts;
  }

  // Always connect cleanly via the wide back corridor (Z = -3.35) or front hub (Z = 1.82)
  const backAisle = toPos.z < -2.65;
  if (fz === "front" && backAisle) {
    if (fromPos.x > 0.7 && fromPos.z > 2.0) pts.push(new THREE.Vector3(0.42, 0, 2.28));
    pts.push(new THREE.Vector3(-0.05, 0, 1.82));
    pts.push(new THREE.Vector3(-0.05, 0, -3.35));
  } else if (fz === "front" && tz === "right") {
    if (fromPos.x > 0.7 && fromPos.z > 2.0) pts.push(new THREE.Vector3(0.42, 0, 2.28));
    pts.push(new THREE.Vector3(1.86, 0, 1.80));
  } else if (fz === "front" && tz === "left") {
    if (fromPos.x > 0.7 && fromPos.z > 2.0) pts.push(new THREE.Vector3(0.42, 0, 2.28));
    pts.push(new THREE.Vector3(-0.05, 0, 1.82));
    pts.push(new THREE.Vector3(-1.88, 0, 1.82));
  } else if (fz === "right" && tz === "back") {
    pts.push(new THREE.Vector3(1.86, 0, -3.35));
  } else if (fz === "left" && tz === "back") {
    pts.push(new THREE.Vector3(-1.88, 0, -3.35));
  } else if (fz === "back" && tz === "left") {
    pts.push(new THREE.Vector3(-1.88, 0, -3.35));
  } else if (fz === "back" && tz === "right") {
    pts.push(new THREE.Vector3(1.86, 0, -3.35));
  } else if (fz === "back" && tz === "front") {
    pts.push(new THREE.Vector3(-0.05, 0, -3.35));
    pts.push(new THREE.Vector3(-0.05, 0, 1.82));
    pts.push(new THREE.Vector3(0.42, 0, 2.28));
  } else if (fz === "left" && tz === "front") {
    pts.push(new THREE.Vector3(-1.88, 0, 1.82));
    pts.push(new THREE.Vector3(-0.05, 0, 1.82));
    pts.push(new THREE.Vector3(0.42, 0, 2.28));
  } else if (fz === "right" && tz === "front") {
    pts.push(new THREE.Vector3(1.86, 0, 1.80));
    pts.push(new THREE.Vector3(0.42, 0, 2.28));
  }

  pts.push(toPos.clone());
  return pts;
}

export class AnimatedShopkeeper {
  constructor(scene, callbacks = {}) {
    this.scene = scene;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onDelivered = callbacks.onDelivered || (() => {});
    this.onBatchComplete = callbacks.onBatchComplete || (() => {});

    this.root = new THREE.Group();
    this.root.name = "AnimatedShopkeeper";
    this.root.position.copy(HOME_POS);
    this.root.rotation.y = HOME_YAW;
    this.scene.add(this.root);

    this.bones = {};
    this.restQuat = {};
    this.restPos = {};
    this.ready = false;
    this.paused = false;

    this.gripAnchor = new THREE.Group();
    this.basket = buildShoppingBasket();
    this.basket.position.set(0, 1.02, 0.34);
    this.root.add(this.basket);

    this.registry = new Map();
    this._texLoader = new THREE.TextureLoader();

    // Active SINGLE-TRIP batch state
    this.batchStops = [];     // remaining stops to collect [{ product, quantity, dropPositions }]
    this.collectedItems = []; // [{ mesh, def, dropPos }] currently inside basket/hand
    this.allBatchSummary = []; // for final chat confirmation
    this.currentStop = null;
    this.inTrip = false;

    this.state = "IDLE_COUNTER";
    this.stateTime = 0;
    this.walkPhase = 0;
    this.waypoints = [];
    this.wpIdx = 0;
    this.targetYaw = HOME_YAW;
    this.speakTimer = 0;
    this.waveTimer = 0;

    this.walkWeight = 0;
    this.carryWeight = 0;
    this.reachWeight = 0;
    this.bendWeight = 0;
    this.headYaw = 0;
    this.headPitch = 0;

    this._tmpE = new THREE.Euler(0, 0, 0, "XYZ");
    this._tmpQ = new THREE.Quaternion();
    this._dir = new THREE.Vector3();
  }

  _createProductMesh(def, unitIdx = 0) {
    const tex = def.texture
      ? (() => {
          const t = this._texLoader.load(def.texture);
          t.colorSpace = THREE.SRGBColorSpace;
          return t;
        })()
      : makeLabelTexture(def);
    const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.03 });
    const sideMat = new THREE.MeshStandardMaterial({ color: def.color || 0xe8dfd0, roughness: 0.58 });
    const geo = new THREE.BoxGeometry(def.size[0], def.size[1], def.size[2]);
    const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, frontMat, frontMat]);
    mesh.name = `SKU_${def.id}_${unitIdx}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  syncInventory(items) {
    for (const def of items || []) {
      if (this.registry.has(def.id)) {
        this.registry.get(def.id).def = def;
        continue;
      }
      const shelfMeshes = [];
      const count = Math.max(0, Math.min(def.stock, 5));
      for (let i = 0; i < count; i++) {
        const mesh = this._createProductMesh(def, i);
        const ox = def.aisle === "left" ? -i * 0.06 : def.aisle === "right" ? i * 0.06 : 0;
        const oz = def.aisle === "center" || def.aisle === "cooler" ? -i * 0.06 : 0;
        mesh.position.set(def.shelfPos[0] + ox, def.shelfPos[1], def.shelfPos[2] + oz);
        mesh.rotation.y = def.aisle === "left" ? Math.PI * 0.5 : def.aisle === "right" ? -Math.PI * 0.5 : 0;
        this.scene.add(mesh);
        shelfMeshes.push(mesh);
      }
      this.registry.set(def.id, { def, shelfMeshes, deliveredMeshes: [] });
    }
  }

  resetAllProducts(items) {
    this.batchStops = [];
    this.collectedItems.forEach((c) => c.mesh.parent?.remove(c.mesh));
    this.collectedItems = [];
    this.allBatchSummary = [];
    this.currentStop = null;
    this.inTrip = false;
    this.basket.visible = false;
    for (const entry of this.registry.values()) {
      for (const m of entry.shelfMeshes) m.parent?.remove(m);
      for (const m of entry.deliveredMeshes) m.parent?.remove(m);
    }
    this.registry.clear();
    this.root.position.copy(HOME_POS);
    this.root.rotation.y = HOME_YAW;
    this.syncInventory(items);
    this._setState("IDLE_COUNTER");
  }

  async load() {
    const loader = new GLTFLoader();
    return new Promise((resolve, reject) => {
      loader.load(
        "/output/shopkeeper.glb",
        (gltf) => {
          const model = gltf.scene;
          model.traverse((obj) => {
            if (obj.isBone) {
              this.bones[obj.name] = obj;
              this.restQuat[obj.name] = obj.quaternion.clone();
              this.restPos[obj.name] = obj.position.clone();
            }
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              obj.frustumCulled = false;
            }
          });
          const handR = this.bones["Hand_R"];
          if (handR) {
            this.gripAnchor.position.set(0.0, 0.09, -0.055);
            handR.add(this.gripAnchor);
          }
          this.root.add(model);
          this.ready = true;
          this._setState("IDLE_COUNTER");
          resolve(this);
        },
        undefined,
        reject
      );
    });
  }

  triggerSpeakGesture(duration = 1.8) {
    this.speakTimer = Math.max(this.speakTimer, duration);
  }

  triggerWelcomeWave(duration = 2.6) {
    this.waveTimer = Math.max(this.waveTimer || 0, duration);
    this.triggerSpeakGesture(duration);
  }

  /**
   * Queue ONE single-trip batch of stops.
   * If already mid-trip and append=true (or customer adds an item while walking),
   * safely appends the new stops right into the active trip!
   */
  startBatchTrip(stops, append = false) {
    if (!stops || !stops.length) return;
    this.paused = false;
    this.batchStops.push(...stops);
    this.allBatchSummary.push(...stops);

    const totalPending = this.collectedItems.length + this.batchStops.reduce((s, x) => s + x.quantity, 0);
    if (totalPending > 1) {
      this.basket.visible = true;
    }

    // If currently returning to counter, pivot seamlessly to collect the newly added stop!
    if (this.inTrip && (this.state === "RETURN_TO_COUNTER" || append) && this.state !== "REACH_GRAB") {
      if (this.state === "RETURN_TO_COUNTER") {
        this._advanceToNextStop();
      }
      return;
    }

    if (!this.inTrip) {
      this.inTrip = true;
      this.collectedItems = [];
      this._setState("START_TRIP");
    }
  }

  _advanceToNextStop() {
    if (this.batchStops.length > 0) {
      this.currentStop = this.batchStops.shift();
      const target = new THREE.Vector3(...this.currentStop.product.standPos);
      this.waypoints = routeBetween(this.root.position, target);
      this.wpIdx = 0;
      this._setState("WALK_TO_STOP");
    } else {
      this.currentStop = null;
      this.waypoints = routeBetween(this.root.position, HOME_POS);
      this.wpIdx = 0;
      this._setState("RETURN_TO_COUNTER");
    }
  }

  _collectCurrentStopIntoBasket() {
    const stop = this.currentStop;
    if (!stop) return;
    const entry = this.registry.get(stop.product.id);
    for (let i = 0; i < stop.quantity; i++) {
      let mesh = entry && entry.shelfMeshes.length > 0
        ? entry.shelfMeshes.shift()
        : this._createProductMesh(stop.product, 90 + i);

      // Place neatly inside the carried 3D basket
      const idx = this.collectedItems.length;
      const col = idx % 3;
      const row = Math.floor(idx / 3) % 2;
      const stack = Math.floor(idx / 6);
      this.basket.add(mesh);
      mesh.scale.setScalar(0.82);
      mesh.position.set(-0.11 + col * 0.11, -0.02 + stack * 0.12, -0.05 + row * 0.10);
      mesh.rotation.set(0, (i % 2 === 0 ? 0.12 : -0.12), 0);

      this.collectedItems.push({
        mesh,
        def: stop.product,
        dropPos: stop.dropPositions[i] || [1.46 + (idx % 4) * 0.16, COUNTER_TOP_Y, 3.42],
      });
    }
    this.basket.visible = true;
  }

  _placeAllCollectedOnCounter() {
    for (const item of this.collectedItems) {
      this.scene.add(item.mesh);
      item.mesh.scale.setScalar(1.0);
      item.mesh.position.set(
        item.dropPos[0],
        COUNTER_TOP_Y + item.def.size[1] * 0.5,
        item.dropPos[2]
      );
      item.mesh.rotation.set(0, (Math.random() - 0.5) * 0.14, 0);
      const entry = this.registry.get(item.def.id);
      if (entry) entry.deliveredMeshes.push(item.mesh);
      this.onDelivered({ def: item.def });
    }
    const summary = this.allBatchSummary.slice();
    this.collectedItems = [];
    this.allBatchSummary = [];
    this.basket.visible = false;
    this.triggerSpeakGesture(2.0);
    this.onBatchComplete(summary);
  }

  _setState(next) {
    this.state = next;
    this.stateTime = 0;
    const stop = this.currentStop;
    const totalLeft = this.batchStops.length;
    const labels = {
      IDLE_COUNTER: "Ready at billing counter — ask by voice or text",
      START_TRIP: "Finding your products in one trip…",
      WALK_TO_STOP: stop ? `Walking to ${stop.product.aisle === "cooler" ? "refrigerator" : `${stop.product.aisle} aisle`} for ${stop.product.name}` : "Walking to shelf",
      TURN_TO_SHELF: stop ? `Facing ${stop.product.name} shelf` : "Facing shelf",
      REACH_GRAB: stop ? `Collecting ${stop.quantity} × ${stop.product.name}${totalLeft ? ` (${totalLeft} more stop${totalLeft > 1 ? "s" : ""})` : ""}` : "Collecting product",
      RETURN_TO_COUNTER: `Returning to counter with all ${this.collectedItems.length} item${this.collectedItems.length === 1 ? "" : "s"}…`,
      TURN_TO_COUNTER: "Turning to billing counter",
      PLACE_ALL: "Placing all your products on the counter…",
      RETURN_IDLE: "All requested products delivered!",
    };
    this.onStateChange(next, labels[next] || next, stop?.product?.name || "");
  }

  _applyDelta(name, rx, ry, rz) {
    const bone = this.bones[name];
    const rq = this.restQuat[name];
    if (!bone || !rq) return;
    this._tmpE.set(rx, ry, rz, "XYZ");
    this._tmpQ.setFromEuler(this._tmpE);
    bone.quaternion.copy(rq).multiply(this._tmpQ);
  }

  _moveAlongWaypoints(dt) {
    if (this.wpIdx >= this.waypoints.length) return true;
    const target = this.waypoints[this.wpIdx];
    this._dir.subVectors(target, this.root.position);
    this._dir.y = 0;
    const dist = this._dir.length();
    if (dist < 0.09) {
      this.root.position.x = target.x;
      this.root.position.z = target.z;
      this.wpIdx++;
      return this.wpIdx >= this.waypoints.length;
    }
    this._dir.normalize();
    const desiredYaw = Math.atan2(this._dir.x, this._dir.z);
    this.root.rotation.y = lerpAngle(this.root.rotation.y, desiredYaw, dt * TURN_SPEED);
    const step = Math.min(dist, WALK_SPEED * dt);
    this.root.position.x += this._dir.x * step;
    this.root.position.z += this._dir.z * step;
    this.walkPhase += step * 4.7;
    return false;
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    const head = this.bones["Head"];
    if (head) return head.getWorldPosition(out);
    return out.copy(this.root.position).add(new THREE.Vector3(0, 1.55, 0));
  }

  update(dt, customerPos = null, isAtCounter = false) {
    if (!this.ready || this.paused) return;
    const d = Math.min(dt, 0.05);
    this.stateTime += d;
    if (this.speakTimer > 0) this.speakTimer = Math.max(0, this.speakTimer - d);
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - d);

    let targetWalk = 0;
    let targetCarry = this.basket.visible ? 1 : 0;
    let targetReach = 0;
    let targetBend = 0;
    let targetHeadYaw = 0;
    let targetHeadPitch = 0;

    switch (this.state) {
      case "IDLE_COUNTER":
        if (isAtCounter && customerPos) {
          const dx = customerPos.x - this.root.position.x;
          const dz = customerPos.z - this.root.position.z;
          const desiredYaw = Math.max(-0.85, Math.min(0.85, Math.atan2(dx, dz)));
          this.root.rotation.y = lerpAngle(this.root.rotation.y, desiredYaw, d * 2.8);
          targetHeadYaw = Math.max(-0.55, Math.min(0.55, desiredYaw - this.root.rotation.y));
          targetHeadPitch = -0.04;
        } else {
          this.root.rotation.y = lerpAngle(this.root.rotation.y, HOME_YAW, d * 2.0);
          targetHeadYaw = Math.sin(this.stateTime * 0.65) * 0.16;
        }
        break;

      case "START_TRIP":
        if (this.stateTime > 0.55) {
          this._advanceToNextStop();
        }
        break;

      case "WALK_TO_STOP":
        targetWalk = 1;
        if (this._moveAlongWaypoints(d)) {
          this.targetYaw = this.currentStop.product.shelfYaw;
          this._setState("TURN_TO_SHELF");
        }
        break;

      case "TURN_TO_SHELF":
        this.root.rotation.y = lerpAngle(this.root.rotation.y, this.targetYaw, d * TURN_SPEED);
        if (Math.abs(lerpAngle(this.root.rotation.y, this.targetYaw, 1) - this.targetYaw) < 0.08 || this.stateTime > 0.9) {
          this.root.rotation.y = this.targetYaw;
          this._setState("REACH_GRAB");
        }
        break;

      case "REACH_GRAB": {
        const p = smoothstep(this.stateTime < 0.7 ? this.stateTime / 0.7 : 1.0 - (this.stateTime - 0.7) / 0.6);
        targetReach = p;
        targetBend = this.currentStop?.product.lowShelf ? p * 0.92 : p * 0.16;
        targetHeadPitch = this.currentStop?.product.lowShelf ? 0.34 * p : 0.08 * p;
        if (this.stateTime >= 0.7 && this.currentStop) {
          this._collectCurrentStopIntoBasket();
          this.currentStop = null;
        }
        if (this.stateTime >= 1.3) {
          this._advanceToNextStop();
        }
        break;
      }

      case "RETURN_TO_COUNTER":
        targetWalk = 1;
        targetCarry = 1;
        if (this._moveAlongWaypoints(d)) {
          this.targetYaw = HOME_YAW;
          this._setState("TURN_TO_COUNTER");
        }
        break;

      case "TURN_TO_COUNTER":
        targetCarry = 1;
        this.root.rotation.y = lerpAngle(this.root.rotation.y, this.targetYaw, d * TURN_SPEED);
        if (Math.abs(lerpAngle(this.root.rotation.y, this.targetYaw, 1) - this.targetYaw) < 0.08 || this.stateTime > 0.9) {
          this.root.rotation.y = this.targetYaw;
          this._setState("PLACE_ALL");
        }
        break;

      case "PLACE_ALL": {
        const p = smoothstep(this.stateTime < 0.7 ? this.stateTime / 0.7 : 1.0 - (this.stateTime - 0.7) / 0.65);
        targetReach = p * 0.85;
        targetBend = p * 0.22;
        targetHeadPitch = 0.22 * p;
        targetCarry = 1.0 - p;
        if (this.stateTime >= 0.7 && this.collectedItems.length > 0) {
          this._placeAllCollectedOnCounter();
        }
        if (this.stateTime >= 1.35) {
          this.inTrip = false;
          this._setState("RETURN_IDLE");
        }
        break;
      }

      case "RETURN_IDLE":
        if (this.stateTime > 0.9) {
          this._setState("IDLE_COUNTER");
        }
        break;
    }

    const k = Math.min(1, d * 7.5);
    this.walkWeight += (targetWalk - this.walkWeight) * k;
    this.carryWeight += (targetCarry - this.carryWeight) * k;
    this.reachWeight += (targetReach - this.reachWeight) * k;
    this.bendWeight += (targetBend - this.bendWeight) * k;
    this.headYaw += (targetHeadYaw - this.headYaw) * Math.min(1, d * 4.5);
    this.headPitch += (targetHeadPitch - this.headPitch) * Math.min(1, d * 4.5);

    const t = performance.now() * 0.001;
    const breath = Math.sin(t * 2.1) * 0.018;
    const speakWave = this.speakTimer > 0 ? Math.sin(t * 7.5) * 0.14 : 0;
    const sWalk = Math.sin(this.walkPhase);
    const cWalk = Math.cos(this.walkPhase);
    const ww = this.walkWeight;
    const cw = this.carryWeight;
    const rw = this.reachWeight;
    const bw = this.bendWeight;

    const hips = this.bones["Hips"];
    const rhp = this.restPos["Hips"];
    if (hips && rhp) hips.position.y = rhp.y + Math.abs(sWalk) * 0.028 * ww - bw * 0.16;
    this.basket.position.y = 1.00 + Math.abs(sWalk) * 0.024 * ww - bw * 0.14;

    this._applyDelta("Hips", bw * 0.14, sWalk * 0.07 * ww, 0);
    this._applyDelta("Spine", bw * 0.34 + breath * 0.6, -sWalk * 0.06 * ww, 0);
    this._applyDelta("Chest", bw * 0.22 + breath, -sWalk * 0.08 * ww, 0);
    this._applyDelta("Neck", this.headPitch * 0.35 - bw * 0.22, this.headYaw * 0.35, 0);
    this._applyDelta("Head", this.headPitch * 0.65 - bw * 0.18 + speakWave * 0.25, this.headYaw * 0.65, Math.sin(t * 0.9) * 0.02);

    const thighSwing = 0.44 * sWalk * ww;
    const kneeL = Math.max(0, -cWalk) * 0.62 * ww + bw * 0.48;
    const kneeR = Math.max(0, cWalk) * 0.62 * ww + bw * 0.48;
    this._applyDelta("Thigh_L", thighSwing - bw * 0.38, 0, 0);
    this._applyDelta("Shin_L", kneeL, 0, 0);
    this._applyDelta("Foot_L", -thighSwing * 0.4 - kneeL * 0.35, 0, 0);

    this._applyDelta("Thigh_R", -thighSwing - bw * 0.38, 0, 0);
    this._applyDelta("Shin_R", kneeR, 0, 0);
    this._applyDelta("Foot_R", thighSwing * 0.4 - kneeR * 0.35, 0, 0);

    // Both arms hold the basket steadily when carrying!
    this._applyDelta("UpperArm_L", (-thighSwing * 0.72) * (1 - cw) + (-0.52) * cw + breath - Math.abs(speakWave) * 1.4, 0, 0.06 + Math.abs(speakWave) * 0.4);
    this._applyDelta("Forearm_L", (-0.18 * ww) * (1 - cw) + (-0.98) * cw - Math.abs(speakWave) * 2.5, 0, 0);

    const uaSwing = thighSwing * 0.72;
    const waveAmt = this.waveTimer > 0 ? Math.min(1, this.waveTimer) : 0;
    const waveOsc = Math.sin(t * 7.2) * 0.34 * waveAmt;
    const uaX = uaSwing * (1 - cw - rw) + (-0.52) * cw + (-1.28) * rw - Math.abs(speakWave) * 1.2 * (1 - cw - rw) - 2.15 * waveAmt;
    const uaZ = -0.06 + 0.08 * cw - 0.32 * waveAmt;
    const faX = (-0.18 * ww) * (1 - cw - rw) + (-0.98) * cw + (-0.28) * rw - Math.abs(speakWave) * 2.2 * (1 - cw - rw) - 0.65 * waveAmt;
    this._applyDelta("UpperArm_R", uaX, 0, uaZ);
    this._applyDelta("Forearm_R", faX, 0, waveOsc);
    this._applyDelta("Hand_R", -0.15 * rw, 0, waveOsc * 0.6);
  }
}
