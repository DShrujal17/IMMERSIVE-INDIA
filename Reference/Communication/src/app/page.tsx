'use client';

import dynamic from 'next/dynamic';
import { ChatPanel } from '@/components/chat/ChatPanel';

const KariyanaStoreScene = dynamic(
  () =>
    import('@/components/three/KariyanaStoreScene').then(
      (mod) => mod.KariyanaStoreScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#2b1e16] text-amber-100">
        <div className="text-center">
          <div className="mb-2 text-lg font-semibold">
            Opening Shree Ganesh Kariyana Store...
          </div>
          <p className="text-xs text-amber-200/70">Loading 3D environment</p>
        </div>
      </div>
    ),
  }
);

export default function HomePage() {
  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <KariyanaStoreScene />
      <ChatPanel />
    </main>
  );
}
