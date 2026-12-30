import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Footprints,
  Gamepad2,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Orbit,
  RotateCcw,
  ShoppingBag,
  UserCheck,
  X,
} from 'lucide-react';
import type { ProductHotspot, RoomBounds, ShopMetadata } from '../types';
import { FirstPersonController } from '../viewer/firstPersonController';
import { InteractionManager, type RaycastTarget } from '../viewer/interactionManager';
import { disposeObject3D, loadShopGlb } from '../viewer/shopLoader';
import { VirtualJoystick } from './VirtualJoystick';

export type ViewerMode = 'walk' | 'orbit';

interface ShopViewerProps {
  modelUrl: string | null;
  downloadUrl: string | null;
  jobId: string | null;
  shopId?: string | null;
  shopMetadata?: ShopMetadata | null;
}

const DEFAULT_BOUNDS: RoomBounds = {
  minX: -3.2,
  maxX: 3.2,
  minZ: -4.2,
  maxZ: 4.2,
  floorY: 0,
  ceilingY: 3.1,
};

export function ShopViewer({
  modelUrl,
  downloadUrl,
  jobId,
  shopId,
  shopMetadata,
}: ShopViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const fppRef = useRef<FirstPersonController | null>(null);
  const interactionRef = useRef<InteractionManager | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  const orbitFramingRef = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const metadataRef = useRef<ShopMetadata | null>(shopMetadata ?? null);
  metadataRef.current = shopMetadata ?? null;

  const [viewerMode, setViewerMode] = useState<ViewerMode>('walk');
  const viewerModeRef = useRef<ViewerMode>('walk');
  viewerModeRef.current = viewerMode;

  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [eyeHeight, setEyeHeight] = useState<number>(shopMetadata?.entranceSpawn?.y ?? 1.65);

  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ceilingHidden, setCeilingHidden] = useState(false);
  const [hasCeilingMesh, setHasCeilingMesh] = useState(false);

  const [hoveredTarget, setHoveredTarget] = useState<RaycastTarget | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductHotspot | null>(null);
  const [nearShopkeeper, setNearShopkeeper] = useState(false);
  const [shopkeeperDialogOpen, setShopkeeperDialogOpen] = useState(false);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);

  const [showTouchPad, setShowTouchPad] = useState<boolean>(() =>
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0),
  );

  const hoveredTargetRef = useRef<RaycastTarget | null>(null);
  const nearShopkeeperRef = useRef(false);
  const selectedProductRef = useRef<ProductHotspot | null>(null);
  selectedProductRef.current = selectedProduct;
  const shopkeeperOpenRef = useRef(false);
  shopkeeperOpenRef.current = shopkeeperDialogOpen;

  const switchMode = useCallback((mode: ViewerMode) => {
    setViewerMode(mode);
    viewerModeRef.current = mode;
    const fpp = fppRef.current;
    const orbit = orbitControlsRef.current;
    const cam = cameraRef.current;

    if (mode === 'walk') {
      if (orbit) orbit.enabled = false;
      if (fpp) {
        fpp.setEnabled(true);
        fpp.resetToEntrance();
      }
      // Show ceiling cleanly in interior walk mode
      if (modelRootRef.current) {
        modelRootRef.current.traverse((obj) => {
          if (obj.name === 'Ceiling') obj.visible = true;
        });
        setCeilingHidden(false);
      }
    } else {
      if (fpp) fpp.setEnabled(false);
      if (orbit && cam) {
        orbit.enabled = true;
        const framing = orbitFramingRef.current;
        if (framing) {
          cam.position.copy(framing.position);
          orbit.target.copy(framing.target);
        }
        orbit.update();
      }
    }
  }, []);

  const resetPosition = useCallback(() => {
    if (viewerModeRef.current === 'walk') {
      fppRef.current?.resetToEntrance();
      return;
    }
    const cam = cameraRef.current;
    const orbit = orbitControlsRef.current;
    const framing = orbitFramingRef.current;
    if (cam && orbit && framing) {
      cam.position.copy(framing.position);
      orbit.target.copy(framing.target);
      orbit.update();
    }
  }, []);

  const toggleCeiling = useCallback(() => {
    const root = modelRootRef.current;
    if (!root) return;
    const nextHidden = !ceilingHidden;
    root.traverse((obj) => {
      if (obj.name === 'Ceiling') {
        obj.visible = !nextHidden;
      }
    });
    setCeilingHidden(nextHidden);
  }, [ceilingHidden]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted environments
    }
  }, []);

  const handleEyeHeightChange = (nextHeight: number) => {
    setEyeHeight(nextHeight);
    fppRef.current?.setEyeHeight(nextHeight);
  };

  const openShopkeeperDialog = useCallback(() => {
    fppRef.current?.unlock();
    setSelectedProduct(null);
    setShopkeeperDialogOpen(true);
    const firstTopic = metadataRef.current?.shopkeeper?.qaTopics?.[0]?.id ?? null;
    setActiveTopicId((prev) => prev ?? firstTopic);
  }, []);

  const handleCanvasAction = useCallback(() => {
    if (!modelUrl || isLoading || loadError) return;
    if (viewerModeRef.current === 'walk') {
      if (!fppRef.current?.isLocked) {
        if (!selectedProductRef.current && !shopkeeperOpenRef.current) {
          fppRef.current?.lock();
        }
        return;
      }
      const target = hoveredTargetRef.current;
      if (target?.kind === 'product') {
        fppRef.current.unlock();
        setShopkeeperDialogOpen(false);
        setSelectedProduct(target.product);
      } else if (target?.kind === 'shopkeeper' || nearShopkeeperRef.current) {
        openShopkeeperDialog();
      }
    }
  }, [isLoading, loadError, modelUrl, openShopkeeperDialog]);

  const handleCanvasMouseClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (viewerModeRef.current === 'walk') {
        handleCanvasAction();
        return;
      }
      const host = canvasHostRef.current;
      const cam = cameraRef.current;
      const inter = interactionRef.current;
      if (!host || !cam || !inter) return;
      const rect = host.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = inter.updateHover(cam, ndcX, ndcY);
      if (hit?.kind === 'product') {
        setShopkeeperDialogOpen(false);
        setSelectedProduct(hit.product);
      } else if (hit?.kind === 'shopkeeper') {
        openShopkeeperDialog();
      }
    },
    [handleCanvasAction, openShopkeeperDialog],
  );

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Keyboard shortcut: E to talk with shopkeeper or inspect targeted product
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!modelUrl || viewerModeRef.current !== 'walk') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'KeyE') {
        e.preventDefault();
        if (shopkeeperOpenRef.current) {
          setShopkeeperDialogOpen(false);
          return;
        }
        if (selectedProductRef.current) {
          setSelectedProduct(null);
          return;
        }
        const target = hoveredTargetRef.current;
        if (target?.kind === 'shopkeeper' || nearShopkeeperRef.current) {
          openShopkeeperDialog();
        } else if (target?.kind === 'product') {
          fppRef.current?.unlock();
          setSelectedProduct(target.product);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modelUrl, openShopkeeperDialog]);

  // Update metadata live if previewData arrives slightly after GLB or updates
  useEffect(() => {
    if (shopMetadata) {
      fppRef.current?.setNavigationData(
        shopMetadata.roomBounds,
        shopMetadata.colliders,
        shopMetadata.entranceSpawn,
      );
      interactionRef.current?.setTarget(modelRootRef.current, shopMetadata);
      if (typeof shopMetadata.entranceSpawn?.y === 'number') {
        setEyeHeight(shopMetadata.entranceSpawn.y);
        fppRef.current?.setEyeHeight(shopMetadata.entranceSpawn.y);
      }
    }
  }, [shopMetadata]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef2f6');

    const width = host.clientWidth || 640;
    const height = host.clientHeight || 480;

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.08, 120);
    camera.position.set(0, 1.65, 3.0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;

    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.8;
    orbit.maxDistance = 45;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.enabled = false;
    orbitControlsRef.current = orbit;

    const initialMeta = metadataRef.current;
    const fpp = new FirstPersonController(camera, renderer.domElement, {
      bounds: initialMeta?.roomBounds ?? DEFAULT_BOUNDS,
      colliders: initialMeta?.colliders ?? [],
      spawn: initialMeta?.entranceSpawn ?? { x: 0, y: 1.65, z: 3.0, yawDeg: 0 },
      eyeHeight: initialMeta?.entranceSpawn?.y ?? 1.65,
      onLockChange: (locked) => setIsPointerLocked(locked),
    });
    fpp.setEnabled(true);
    fppRef.current = fpp;

    const interaction = new InteractionManager();
    interactionRef.current = interaction;

    // Balanced indoor ambient + soft key directional lighting
    const hemi = new THREE.HemisphereLight('#fffdf8', '#c8b89f', 0.65);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#fff8eb', 0.95);
    dirLight.position.set(4.5, 8.5, 5.5);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#e8f1ff', 0.35);
    fillLight.position.set(-5, 4, -5);
    scene.add(fillLight);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.floor(entry.contentRect.width));
        const h = Math.max(100, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(host);

    const clock = new THREE.Clock();
    let hoverFrameCounter = 0;

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();

      if (mixerRef.current) {
        mixerRef.current.update(dt);
      }

      if (viewerModeRef.current === 'walk') {
        fpp.update(dt);

        // Throttle raycast hover + proximity checks to ~20 Hz for buttery FPS
        hoverFrameCounter += 1;
        if (hoverFrameCounter % 3 === 0) {
          const hit = interaction.updateHover(camera, 0, 0);
          hoveredTargetRef.current = hit;
          setHoveredTarget((prev) =>
            prev?.meshName === hit?.meshName && prev?.kind === hit?.kind ? prev : hit,
          );

          const isNear = interaction.checkShopkeeperProximity(camera.position);
          if (nearShopkeeperRef.current !== isNear) {
            nearShopkeeperRef.current = isNear;
            setNearShopkeeper(isNear);
          }
        }
      } else {
        orbit.update();
      }

      renderer.render(scene, camera);
    };
    animate();

    setSelectedProduct(null);
    setShopkeeperDialogOpen(false);
    setHoveredTarget(null);
    setNearShopkeeper(false);

    if (modelUrl) {
      setIsLoading(true);
      setLoadProgress(0);
      setLoadError(null);
      setCeilingHidden(false);
      setHasCeilingMesh(false);

      loadShopGlb(modelUrl, (pct) => {
        if (!disposed) setLoadProgress(pct);
      })
        .then((loaded) => {
          if (disposed) {
            disposeObject3D(loaded.root);
            return;
          }

          if (modelRootRef.current) {
            scene.remove(modelRootRef.current);
            disposeObject3D(modelRootRef.current);
          }

          scene.add(loaded.root);
          modelRootRef.current = loaded.root;
          mixerRef.current = loaded.mixer;
          setHasCeilingMesh(loaded.hasCeiling);

          const box = new THREE.Box3().setFromObject(loaded.root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 2);

          orbitFramingRef.current = {
            position: new THREE.Vector3(center.x, Math.max(1.5, size.y * 0.55), center.z + maxDim * 1.1),
            target: new THREE.Vector3(center.x, size.y * 0.35, center.z),
          };
          orbit.maxDistance = Math.max(15, maxDim * 3.5);

          const meta = metadataRef.current;
          const activeBounds = meta?.roomBounds ?? loaded.fallbackBounds;
          const activeColliders = meta?.colliders?.length ? meta.colliders : loaded.fallbackColliders;
          const activeSpawn = meta?.entranceSpawn ?? {
            x: center.x,
            y: 1.65,
            z: Math.max(activeBounds.minZ + 0.6, activeBounds.maxZ - 0.8),
            yawDeg: 0,
          };

          fpp.setNavigationData(activeBounds, activeColliders, activeSpawn);
          interaction.setTarget(loaded.root, meta);

          // Always start customers inside the shop in First-Person Perspective
          setViewerMode('walk');
          viewerModeRef.current = 'walk';
          orbit.enabled = false;
          fpp.setEnabled(true);
          fpp.resetToEntrance();

          setIsLoading(false);
          setLoadProgress(100);
        })
        .catch((err) => {
          if (disposed) return;
          setIsLoading(false);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Failed to load generated GLB model in Three.js viewer.',
          );
        });
    } else {
      setIsLoading(false);
      setLoadProgress(null);
      setLoadError(null);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      interaction.dispose();
      fpp.dispose();
      orbit.dispose();
      if (modelRootRef.current) {
        scene.remove(modelRootRef.current);
        disposeObject3D(modelRootRef.current);
        modelRootRef.current = null;
      }
      mixerRef.current = null;
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      cameraRef.current = null;
      orbitControlsRef.current = null;
      fppRef.current = null;
      interactionRef.current = null;
    };
  }, [modelUrl]);

  const activeShopkeeper = shopMetadata?.shopkeeper;
  const activeTopic =
    activeShopkeeper?.qaTopics?.find((t) => t.id === activeTopicId) ??
    activeShopkeeper?.qaTopics?.[0] ??
    null;

  return (
    <div
      ref={containerRef}
      className="relative flex h-full min-h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
          <Box className="h-4 w-4 text-indigo-600" />
          <span>{shopMetadata?.shopName ? shopMetadata.shopName : 'Virtual 3D Shop'}</span>
          {shopId && (
            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200">
              {shopId}
            </span>
          )}
          {modelUrl && !isLoading && !loadError && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
              GLB Ready
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {modelUrl && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => switchMode('walk')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewerMode === 'walk'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Footprints className="h-3.5 w-3.5" />
                Walk Inside (FPP)
              </button>
              <button
                type="button"
                onClick={() => switchMode('orbit')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  viewerMode === 'orbit'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                3D Orbit
              </button>
            </div>
          )}

          {viewerMode === 'walk' && modelUrl && (
            <label className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 sm:inline-flex">
              <span>Eye {eyeHeight.toFixed(2)}m</span>
              <input
                type="range"
                min={1.35}
                max={1.85}
                step={0.05}
                value={eyeHeight}
                onChange={(e) => handleEyeHeightChange(parseFloat(e.target.value))}
                className="w-16 accent-indigo-600"
              />
            </label>
          )}

          {viewerMode === 'walk' && modelUrl && (
            <button
              type="button"
              onClick={() => setShowTouchPad((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                showTouchPad
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Toggle on-screen joystick for touch or mouse-free walking"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Touch Pad</span>
            </button>
          )}

          {viewerMode === 'orbit' && hasCeilingMesh && (
            <button
              type="button"
              onClick={toggleCeiling}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
            >
              {ceilingHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {ceilingHidden ? 'Show Ceiling' : 'Cutaway'}
            </button>
          )}

          <button
            type="button"
            onClick={resetPosition}
            disabled={!modelUrl || isLoading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {viewerMode === 'walk' ? 'Entrance' : 'Reset'}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {isFullscreen ? 'Exit' : 'Fullscreen'}
          </button>

          {downloadUrl && (
            <a
              href={downloadUrl}
              download={`${shopId ?? 'immersive-india-shop'}-${jobId ?? 'model'}.glb`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download GLB
            </a>
          )}
        </div>
      </div>

      {/* Three.js Canvas Host + Interactive Overlays */}
      <div className="relative flex-1 bg-slate-100" onClick={handleCanvasMouseClick}>
        <div ref={canvasHostRef} className="h-full min-h-[460px] w-full" />

        {!modelUrl && !isLoading && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-50/85 p-6 text-center">
            <div className="mb-3 rounded-2xl bg-indigo-50 p-4 text-indigo-600 ring-1 ring-indigo-100">
              <Box className="h-9 w-9" />
            </div>
            <h3 className="text-base font-semibold text-slate-800">No Virtual Shop Loaded Yet</h3>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              Upload at least 3 shop photos (6–10 varied angles recommended) and click{' '}
              <span className="font-medium text-slate-800">Generate 3D Model</span> to walk inside your
              reconstructed store.
            </p>
          </div>
        )}

        {isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-xs">
            <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
            <p className="mt-3 text-sm font-medium text-slate-800">
              Loading 3D shop &amp; shopkeeper{loadProgress !== null ? ` (${loadProgress}%)` : '...'}
            </p>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-rose-50/90 p-6 text-center">
            <p className="text-sm font-semibold text-rose-800">Unable to render 3D shop</p>
            <p className="mt-1 max-w-md text-xs text-rose-700">{loadError}</p>
          </div>
        )}

        {/* Crosshair & Hover Prompt in First-Person Mode */}
        {modelUrl && !isLoading && !loadError && viewerMode === 'walk' && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Crosshair
                className={`h-5 w-5 transition ${
                  hoveredTarget ? 'scale-110 text-sky-400 drop-shadow' : 'text-white/75 drop-shadow'
                }`}
              />
            </div>

            {!isPointerLocked && !selectedProduct && !shopkeeperDialogOpen && !showTouchPad && (
              <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    fppRef.current?.lock();
                  }}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-slate-900/85 px-4 py-2 text-xs font-semibold text-white shadow-lg ring-1 ring-white/20 backdrop-blur-xs transition hover:bg-indigo-700"
                >
                  <Footprints className="h-4 w-4 text-sky-300" />
                  Click to Walk Around Shop (Mouse Look + W/A/S/D)
                </button>
              </div>
            )}

            {/* Dynamic Prompt for Shopkeeper or Targeted Product */}
            {(nearShopkeeper || hoveredTarget) && !selectedProduct && !shopkeeperDialogOpen && (
              <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
                <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-slate-900/85 px-3.5 py-2 text-xs font-medium text-white shadow-lg backdrop-blur-xs">
                  {nearShopkeeper && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <UserCheck className="h-3.5 w-3.5" />
                      Near Billing Counter — Press <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono">E</kbd> to talk with Shopkeeper
                    </span>
                  )}
                  {hoveredTarget?.kind === 'product' && (
                    <span className="inline-flex items-center gap-1.5 text-sky-300">
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {hoveredTarget.product.name} — Click or press <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono">E</kbd>
                    </span>
                  )}
                  {hoveredTarget?.kind === 'shopkeeper' && !nearShopkeeper && (
                    <span className="inline-flex items-center gap-1.5 text-amber-200">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Walk closer to counter to talk with Shopkeeper
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Bottom Controls Legend */}
            <div className="pointer-events-none absolute bottom-3 left-3 hidden rounded-lg bg-slate-900/70 px-3 py-1.5 text-[11px] text-slate-100 backdrop-blur-xs sm:block">
              W/A/S/D Walk • Shift Sprint • Mouse Look • Click/E Inspect or Talk • Esc Free Cursor
            </div>
          </>
        )}

        {modelUrl && !isLoading && !loadError && viewerMode === 'orbit' && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-900/70 px-3 py-1.5 text-[11px] text-slate-100 backdrop-blur-xs">
            Drag to rotate • Scroll to zoom • Right-drag to pan • Click products or shopkeeper
          </div>
        )}

        {/* Mobile / Touch Virtual Joystick & Action Button */}
        {modelUrl && !isLoading && !loadError && viewerMode === 'walk' && showTouchPad && (
          <div
            className="pointer-events-none absolute inset-x-4 bottom-4 flex items-end justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-auto">
              <VirtualJoystick onChange={(vec) => fppRef.current?.setJoystickInput(vec)} />
            </div>

            {(nearShopkeeper || hoveredTarget) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (hoveredTarget?.kind === 'product') {
                    setSelectedProduct(hoveredTarget.product);
                    setShopkeeperDialogOpen(false);
                  } else if (nearShopkeeper || hoveredTarget?.kind === 'shopkeeper') {
                    openShopkeeperDialog();
                  }
                }}
                className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
              >
                <MessageSquare className="h-4 w-4" />
                {hoveredTarget?.kind === 'product' ? 'Inspect Product' : 'Talk to Shopkeeper'}
              </button>
            )}
          </div>
        )}

        {/* Selected Product Info Card */}
        {selectedProduct && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 bottom-4 left-4 z-20 max-w-sm rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-sm sm:left-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedProduct.thumbnailDataUrl ? (
                  <img
                    src={selectedProduct.thumbnailDataUrl}
                    alt={selectedProduct.name}
                    className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <ShoppingBag className="h-6 w-6" />
                  </div>
                )}
                <div>
                  <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                    {selectedProduct.category}
                  </span>
                  <h4 className="mt-0.5 text-sm font-bold text-slate-900">{selectedProduct.name}</h4>
                  <p className="text-[11px] text-slate-500">Shelf: {selectedProduct.fixtureName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close product details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
              {selectedProduct.description}
            </p>
            <div className="mt-3 rounded-lg bg-amber-50/80 px-3 py-2 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200/70">
              {selectedProduct.price !== null
                ? `Price: ₹${selectedProduct.price}`
                : selectedProduct.priceNote}
            </div>
          </div>
        )}

        {/* Shopkeeper Conversation Panel */}
        {shopkeeperDialogOpen && activeShopkeeper && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 bottom-4 left-4 z-20 max-w-md rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-sm sm:left-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{activeShopkeeper.name}</h4>
                  <p className="text-[11px] text-slate-500">
                    {activeShopkeeper.role} • {shopMetadata?.shopName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShopkeeperDialogOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close shopkeeper dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
              “{activeShopkeeper.greeting}”
            </p>

            <div className="mt-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Ask Shopkeeper
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeShopkeeper.qaTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setActiveTopicId(topic.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                      activeTopic?.id === topic.id
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {topic.question}
                  </button>
                ))}
              </div>
            </div>

            {activeTopic && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-emerald-950">
                {activeTopic.answer}
              </div>
            )}

            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShopkeeperDialogOpen(false);
                  if (viewerModeRef.current === 'walk') {
                    fppRef.current?.lock();
                  }
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Continue Exploring
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
