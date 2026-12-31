import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { AnimatedShopkeeper } from "/shopkeeper.js";
import { FirstPersonController } from "/firstPerson.js";
import { VoiceController } from "/voice.js";

const container = document.getElementById("viewer-container");
const canvas = document.getElementById("scene-canvas");
const loadingOverlay = document.getElementById("loading-overlay");
const loadingText = document.getElementById("loading-text");
const errorOverlay = document.getElementById("error-overlay");
const errorText = document.getElementById("error-text");
const statusPill = document.getElementById("status-pill");
const statTris = document.getElementById("stat-tris");
const statTex = document.getElementById("stat-tex");
const statSize = document.getElementById("stat-size");
const toggleCeiling = document.getElementById("toggle-ceiling");
const toggleFan = document.getElementById("toggle-fan");
const btnFullscreen = document.getElementById("btn-fullscreen");
const btnReconstruct = document.getElementById("btn-reconstruct");
const btnCompare = document.getElementById("btn-compare");
const btnCloseDrawer = document.getElementById("btn-close-drawer");
const btnRetry = document.getElementById("btn-retry");
const compareDrawer = document.getElementById("compare-drawer");
const photoGrid = document.getElementById("photo-grid");
const limitationsBox = document.getElementById("limitations-box");

// Camera presets matching the actual photographs in Photo/
const CAMERA_PRESETS = {
  storefront: { pos: [0.0, 2.05, 11.4], target: [0.0, 1.55, 2.8], hideCeiling: false },
  interior: { pos: [0.0, 1.62, 4.35], target: [0.0, 1.38, -2.5], hideCeiling: false },
  backwall: { pos: [0.0, 1.52, -0.65], target: [0.0, 1.25, -4.8], hideCeiling: false },
  checkout: { pos: [-0.45, 1.55, 4.65], target: [1.95, 1.25, 3.15], hideCeiling: false },
  leftaisle: { pos: [-1.85, 1.52, 3.85], target: [-2.25, 1.25, -2.8], hideCeiling: false },
  topdown: { pos: [0.0, 12.6, 5.2], target: [0.0, 0.2, 0.0], hideCeiling: true },
  reset: { pos: [0.0, 2.05, 11.4], target: [0.0, 1.55, 2.8], hideCeiling: false },
};

const PHOTO_TO_PRESET = {
  "Shree Ganesh Kirana Storefront.png": "storefront",
  "Indian Grocery Shop Layout Infographic.png": "topdown",
  "Brightly Stocked Kirana Store Interior.png": "interior",
  "Aisle of Everyday Essentials.png": "leftaisle",
  "Organised Grocery Aisle and Checkout.png": "checkout",
  "Organised Indian Grocery Store Aisle.png": "backwall",
  "Welcoming Indian Grocery Store Checkout.png": "checkout",
};

// Scene, Renderer, Camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdce6f0);
scene.fog = new THREE.Fog(0xdce6f0, 28, 70);

// Natural daylight sky dome matching the sunlit storefront photo
const skyGeo = new THREE.SphereGeometry(58, 32, 20);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    topColor: { value: new THREE.Color(0x88b4dc) },
    bottomColor: { value: new THREE.Color(0xf4eee2) },
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    varying vec3 vWorldPos;
    void main() {
      float h = normalize(vWorldPos).y;
      float t = smoothstep(-0.08, 0.55, h);
      gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
    }
  `,
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.08, 120);
camera.position.set(...CAMERA_PRESETS.storefront.pos);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enableRotate = true;
controls.enableZoom = true;
controls.enablePan = true;
controls.minDistance = 0.6;
controls.maxDistance = 30;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(...CAMERA_PRESETS.storefront.target);
controls.update();

// Lighting setup matching the sunlit storefront + warm LED interior
const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x4b4238, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff2dc, 1.85);
sunLight.position.set(6.5, 11.5, 12.0);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 36;
sunLight.shadow.camera.left = -8;
sunLight.shadow.camera.right = 8;
sunLight.shadow.camera.top = 8;
sunLight.shadow.camera.bottom = -8;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

// Interior ceiling warm-white LED fill lights
const interiorLightPositions = [
  [-1.2, 2.95, -3.2],
  [1.2, 2.95, -3.2],
  [0.0, 2.95, -0.4],
  [-1.2, 2.95, 2.4],
  [1.4, 2.95, 2.8],
];
for (const [lx, ly, lz] of interiorLightPositions) {
  const pl = new THREE.PointLight(0xffeed4, 3.6, 12, 1.5);
  pl.position.set(lx, ly, lz);
  scene.add(pl);
}

// Warm amber glow under billing counter overhang
const counterGlow = new THREE.PointLight(0xff9b28, 2.4, 4.2, 1.6);
counterGlow.position.set(1.85, 0.82, 4.08);
scene.add(counterGlow);

// Cool subtle glow inside beverage cooler
const coolerGlow = new THREE.PointLight(0xcbe8ff, 2.2, 4.0, 1.6);
coolerGlow.position.set(-2.30, 1.35, -3.95);
scene.add(coolerGlow);

// First-Person Customer Mode (DEFAULT on open!)
const btnModeToggle = document.getElementById("btn-mode-toggle");
const fpGuide = document.getElementById("fp-guide");
const counterPrompt = document.getElementById("counter-prompt");
const chatPanel = document.getElementById("chat-panel");
const btnChatClose = document.getElementById("btn-chat-close");

let isFirstPerson = true;
let hasGreetedCustomer = false;

function speakAloud(text) {
  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-IN";
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    }
  } catch (_) {}
}

const fp = new FirstPersonController(camera, renderer.domElement, {
  onCounterEnter: () => {
    counterPrompt?.classList.remove("hidden");
    chatPanel?.classList.remove("hidden");
    if (!hasGreetedCustomer) {
      hasGreetedCustomer = true;
      const greeting = "Hello! Welcome to our store. How can I help you today?";
      appendChatMessage("bot", `<strong>Shopkeeper:</strong> ${greeting}`);
      shopkeeper.triggerWelcomeWave(2.8);
      speakAloud(greeting);
    } else {
      shopkeeper.triggerSpeakGesture(1.2);
    }
  },
  onCounterExit: () => {
    counterPrompt?.classList.add("hidden");
  },
});

function setFirstPersonMode(enabled) {
  isFirstPerson = enabled;
  controls.enabled = !enabled;
  fp.setEnabled(enabled);
  fpGuide?.classList.toggle("hidden", !enabled);
  if (btnModeToggle) btnModeToggle.textContent = enabled ? "Orbit 3D" : "First-Person";
  if (enabled) {
    fp.resetToEntrance();
  }
}

btnModeToggle?.addEventListener("click", () => setFirstPersonMode(!isFirstPerson));
btnChatClose?.addEventListener("click", () => chatPanel?.classList.add("hidden"));

// Press E to open/focus chat & release pointer lock
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyE" && document.activeElement !== chatInput) {
    e.preventDefault();
    fp.releasePointerLock();
    chatPanel?.classList.remove("hidden");
    chatInput?.focus();
  }
});

// Start right at the shop entrance in First-Person mode!
setFirstPersonMode(true);

// Model state
let currentModel = null;
let ceilingNodes = [];
let fanBladesNode = null;
let animTargetPos = null;
let animTargetLook = null;

// Animated 3D Shopkeeper & AI Chat elements
const skStatusText = document.getElementById("sk-status-text");
const btnSkPlay = document.getElementById("btn-sk-play");
const btnSkRestart = document.getElementById("btn-sk-restart");
const toggleSkFollow = document.getElementById("toggle-sk-follow");
const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");

function appendChatMessage(role, html) {
  if (!chatMessages) return;
  const div = document.createElement("div");
  div.className = `msg msg-${role}`;
  div.innerHTML = html;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return div;
}

const shopkeeper = new AnimatedShopkeeper(scene, {
  onStateChange: (_state, label) => {
    if (skStatusText) skStatusText.textContent = label;
  },
  onDelivered: async (task) => {
    try {
      await fetch("/api/inventory/deduct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: task.def.id, quantity: 1 }),
      });
    } catch (_) {}
  },
  onBatchComplete: (summaryStops) => {
    const label = summaryStops.map((s) => `${s.quantity} × ${s.product.name}`).join(", ");
    appendChatMessage("system", `Delivered in 1 trip: ${label}`);
    appendChatMessage("bot", `All requested products have been delivered right on the counter: <strong>${label}</strong>! Anything else?`);
    speakAloud(`All requested products have been delivered right on the counter! Anything else?`);
  },
});

shopkeeper.load()
  .then(() => fetch("/api/inventory"))
  .then((r) => r.json())
  .then((data) => shopkeeper.syncInventory(data.items || []))
  .catch(() => {
    if (skStatusText) skStatusText.textContent = "Could not load shopkeeper.glb";
  });

btnSkPlay?.addEventListener("click", () => {
  shopkeeper.paused = !shopkeeper.paused;
  btnSkPlay.textContent = shopkeeper.paused ? "Play" : "Pause";
});

btnSkRestart?.addEventListener("click", async () => {
  try {
    const r = await fetch("/api/inventory/reset", { method: "POST" });
    const data = await r.json();
    shopkeeper.resetAllProducts(data.items || []);
    appendChatMessage("system", "Shop inventory & shelves reset");
  } catch (_) {}
});

let lastSendTime = 0;
let lastSendText = "";

async function sendChatMessage(rawText) {
  const msg = String(rawText || "").trim();
  if (!msg) return;
  // Prevent duplicate rapid submissions from speech recognition firing twice
  const now = Date.now();
  if (msg.toLowerCase() === lastSendText && now - lastSendTime < 1500) return;
  lastSendText = msg.toLowerCase();
  lastSendTime = now;

  appendChatMessage("user", msg.replace(/</g, "&lt;"));
  if (chatInput) chatInput.value = "";
  const typing = appendChatMessage("bot", "<em>Understanding your request…</em>");
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: msg }),
    });
    const data = await res.json();
    typing?.remove();
    appendChatMessage("bot", (data.reply || "How can I help you?").replace(/</g, "&lt;"));
    shopkeeper.triggerSpeakGesture(1.8);
    speakAloud(data.reply || "");
    if (data.action === "retrieve_batch" && Array.isArray(data.stops) && data.stops.length > 0) {
      shopkeeper.startBatchTrip(data.stops, Boolean(data.append));
    } else if (data.action === "retrieve" && data.product) {
      shopkeeper.startBatchTrip([{ product: data.product, quantity: data.quantity || 1, dropPositions: data.dropPositions || [] }], false);
    }
  } catch (err) {
    typing?.remove();
    appendChatMessage("bot", "Sorry, I couldn't reach the shop server right now.");
  }
}

// Voice Command Controller (en-IN, hi-IN, gu-IN)
const btnMic = document.getElementById("btn-mic");
const voiceLang = document.getElementById("voice-lang");
const voiceStatus = document.getElementById("voice-status");

const voice = new VoiceController({
  onState: (state, label) => {
    btnMic?.classList.toggle("listening", state === "listening");
    if (voiceStatus) {
      voiceStatus.textContent = label;
      voiceStatus.classList.toggle("hidden", state === "idle");
    }
  },
  onInterim: (text) => {
    if (chatInput) chatInput.value = text;
  },
  onFinal: (text) => {
    if (chatInput) chatInput.value = text;
    sendChatMessage(text);
  },
  onError: (msg) => {
    appendChatMessage("system", msg);
  },
});

btnMic?.addEventListener("click", () => voice.toggle());
voiceLang?.addEventListener("change", () => voice.setLang(voiceLang.value));

chatForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  sendChatMessage(chatInput?.value || "");
});

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => sendChatMessage(btn.dataset.msg));
});

const _skLookTmp = new THREE.Vector3();

function setStatus(label, busy = false) {
  statusPill.textContent = label;
  statusPill.classList.toggle("busy", busy);
}

function showError(msg) {
  loadingOverlay.classList.add("hidden");
  errorText.textContent = msg;
  errorOverlay.classList.remove("hidden");
  setStatus("Error", false);
}

function formatBytes(bytes) {
  if (!bytes) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function applyCameraPreset(name, instant = false) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  if (isFirstPerson) setFirstPersonMode(false);
  document.querySelectorAll(".cam-btn").forEach((b) => b.classList.toggle("active", b.dataset.preset === name));

  if (ceilingNodes.length) {
    ceilingNodes.forEach((n) => { n.visible = !preset.hideCeiling; });
    toggleCeiling.checked = preset.hideCeiling;
  }

  if (instant) {
    camera.position.set(...preset.pos);
    controls.target.set(...preset.target);
    controls.update();
    animTargetPos = null;
    animTargetLook = null;
  } else {
    animTargetPos = new THREE.Vector3(...preset.pos);
    animTargetLook = new THREE.Vector3(...preset.target);
  }
}

const loader = new GLTFLoader();

function loadGlb(url, report) {
  loadingOverlay.classList.remove("hidden");
  errorOverlay.classList.add("hidden");
  loadingText.textContent = "Loading generated GLB model…";
  setStatus("Loading…", true);

  loader.load(
    url,
    (gltf) => {
      if (currentModel) {
        scene.remove(currentModel);
        currentModel.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) m.dispose();
          }
        });
      }

      currentModel = gltf.scene;
      ceilingNodes = [];
      fanBladesNode = null;

      currentModel.traverse((obj) => {
        if (obj.name === "Ceiling" || obj.name === "Ceiling_Inner" || obj.name === "Ceiling_Slab") {
          ceilingNodes.push(obj);
        }
        // Hide any legacy 2D cutout figure inside an older GLB without modifying the file
        if (obj.name === "Shopkeeper_Figure") obj.visible = false;
        if (obj.name === "CeilingFan_Blades") fanBladesNode = obj;
        if (obj.isMesh) {
          obj.castShadow = !obj.name.startsWith("Floor") && !obj.name.startsWith("Ceiling") && !obj.name.startsWith("Sidewalk");
          obj.receiveShadow = true;
          if (obj.material && obj.material.map) {
            obj.material.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          }
        }
      });

      scene.add(currentModel);

      // Stats
      const stats = report?.glb_stats;
      if (stats) {
        statTris.textContent = `${stats.triangles.toLocaleString()} tris`;
        statTex.textContent = `${stats.textures} embedded textures`;
        statSize.textContent = formatBytes(stats.bytes);
      }
      renderLimitations(report);
      loadingOverlay.classList.add("hidden");
      setStatus("3D Model Live", false);
    },
    (evt) => {
      if (evt.total > 0) {
        const pct = Math.round((evt.loaded / evt.total) * 100);
        loadingText.textContent = `Loading shree_ganesh_kirana_store.glb (${pct}%)`;
      }
    },
    (err) => {
      console.error("GLTFLoader error:", err);
      showError("Failed to load shree_ganesh_kirana_store.glb. Try clicking Rebuild 3D.");
    }
  );
}

function renderLimitations(report) {
  const list = report?.known_limitations || [];
  if (!list.length) {
    limitationsBox.innerHTML = "";
    return;
  }
  limitationsBox.innerHTML = `
    <h4>Reconstruction Notes & Limitations</h4>
    <ul>${list.map((item) => `<li>${item}</li>`).join("")}</ul>
  `;
}

async function fetchStatusAndLoad() {
  try {
    const res = await fetch("/api/status");
    const data = await res.json();
    if (!data.ready || !data.glbUrl) {
      showError("No GLB file generated yet. Click Rebuild 3D to run the reconstruction.");
      return;
    }
    loadGlb(data.glbUrl, data.report);
  } catch (err) {
    showError("Cannot reach local Immersive India server.");
  }
}

async function loadPhotosGallery() {
  try {
    const res = await fetch("/api/photos");
    const data = await res.json();
    photoGrid.innerHTML = "";
    for (const p of data.photos || []) {
      const preset = PHOTO_TO_PRESET[p.filename] || "interior";
      const card = document.createElement("div");
      card.className = "photo-card";
      card.innerHTML = `
        <img src="${p.url}" alt="${p.filename}" loading="lazy" />
        <div class="photo-card-caption">
          <span>${p.filename.replace(/\.png$/i, "")}</span>
          <span>View →</span>
        </div>
      `;
      card.addEventListener("click", () => applyCameraPreset(preset));
      photoGrid.appendChild(card);
    }
  } catch (err) {
    console.warn("Could not load photo gallery:", err);
  }
}

async function triggerReconstruction() {
  btnReconstruct.disabled = true;
  loadingOverlay.classList.remove("hidden");
  loadingText.textContent = "Analyzing photos & reconstructing 3D GLB…";
  setStatus("Rebuilding…", true);
  try {
    const res = await fetch("/api/reconstruct", { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.details || data.error || "Reconstruction failed");
    loadGlb(data.glbUrl, data.report);
  } catch (err) {
    showError(`Reconstruction failed: ${err.message}`);
  } finally {
    btnReconstruct.disabled = false;
  }
}

// Event listeners
document.querySelectorAll(".cam-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyCameraPreset(btn.dataset.preset));
});

toggleCeiling.addEventListener("change", () => {
  ceilingNodes.forEach((n) => { n.visible = !toggleCeiling.checked; });
});

btnFullscreen.addEventListener("click", () => {
  if (!document.fullscreenElement) {
    container.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

document.addEventListener("fullscreenchange", () => {
  btnFullscreen.textContent = document.fullscreenElement ? "Exit Fullscreen" : "Fullscreen";
});

btnCompare.addEventListener("click", () => {
  compareDrawer.classList.toggle("hidden");
});

btnCloseDrawer.addEventListener("click", () => {
  compareDrawer.classList.add("hidden");
});

btnReconstruct.addEventListener("click", triggerReconstruction);
btnRetry.addEventListener("click", fetchStatusAndLoad);

controls.addEventListener("start", () => {
  animTargetPos = null;
  animTargetLook = null;
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Expose lightweight debug hook for automated visual verification
window.__immersiveIndia = {
  setPreset: (name) => applyCameraPreset(name, true),
  getCamera: () => ({ pos: camera.position.toArray(), target: controls.target.toArray() }),
  getSceneReady: () => Boolean(currentModel),
};

// Render loop
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  if (animTargetPos && animTargetLook) {
    camera.position.lerp(animTargetPos, Math.min(1, dt * 4.8));
    controls.target.lerp(animTargetLook, Math.min(1, dt * 4.8));
    if (camera.position.distanceTo(animTargetPos) < 0.03 && controls.target.distanceTo(animTargetLook) < 0.03) {
      animTargetPos = null;
      animTargetLook = null;
    }
  }

  if (fanBladesNode && toggleFan.checked) {
    fanBladesNode.rotation.y += dt * 1.4;
  }

  fp.update(dt);
  shopkeeper.update(dt, isFirstPerson ? camera.position : null, isFirstPerson && fp.atCounter);
  if (!isFirstPerson && toggleSkFollow?.checked && shopkeeper.ready) {
    shopkeeper.getHeadWorldPosition(_skLookTmp);
    controls.target.lerp(_skLookTmp, Math.min(1, dt * 4.0));
  }

  if (!isFirstPerson) controls.update();
  renderer.render(scene, camera);
}

animate();
loadPhotosGallery();
fetchStatusAndLoad();
