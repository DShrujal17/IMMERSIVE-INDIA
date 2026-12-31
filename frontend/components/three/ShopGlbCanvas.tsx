"use client";

import { Component, Suspense, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Center, OrbitControls, useGLTF } from "@react-three/drei";

interface ErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full items-center justify-center bg-sand/60 p-6 text-center text-xs text-stone">
          Unable to render this 3D GLB model. Try regenerating or uploading a valid .glb file.
        </div>
      );
    }
    return this.props.children;
  }
}

function ShopModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return (
    <Center>
      <primitive object={scene} />
    </Center>
  );
}

export default function ShopGlbCanvas({ modelUrl }: { modelUrl: string }) {
  return (
    <CanvasErrorBoundary>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 4.5, 8], fov: 50 }}
        className="h-full w-full"
      >
        <color attach="background" args={["#F5F0E6"]} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[6, 10, 6]} intensity={1.1} castShadow />
        <directionalLight position={[-6, 6, -4]} intensity={0.4} />
        <Suspense fallback={null}>
          <ShopModel url={modelUrl} />
        </Suspense>
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
      </Canvas>
    </CanvasErrorBoundary>
  );
}
