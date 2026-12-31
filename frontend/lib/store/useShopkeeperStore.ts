import { create } from "zustand";
import type { HotspotItemResponse, Product } from "@/lib/api/types";
import { buildNavGrid, findNavPath, type NavGridData } from "@/lib/three/navGrid";

export type ShopkeeperPhase =
  | "idle"
  | "navigating_to_product"
  | "picking_up"
  | "returning_to_counter"
  | "placing_on_counter";

export interface CounterPlacedItem {
  key: string;
  product: Product;
  position: [number, number, number];
}

interface ShopkeeperState {
  phase: ShopkeeperPhase;
  statusMessage: string;
  errorMessage: string | null;
  navGrid: NavGridData | null;
  counterStandPos: [number, number, number];
  counterTopPos: [number, number, number];
  activeHotspot: HotspotItemResponse | null;
  toProductPath: [number, number, number][];
  toCounterPath: [number, number, number][];
  carriedProduct: Product | null;
  counterItems: CounterPlacedItem[];

  initializeScene: (metadata: Record<string, unknown>) => void;
  requestProductByName: (
    query: string,
    hotspots: HotspotItemResponse[],
    currentPos?: [number, number, number]
  ) => { ok: boolean; message: string };
  onReachedProduct: () => void;
  onPickedUp: () => void;
  onReturnedToCounter: () => void;
  onPlacedOnCounter: () => void;
  clearCounter: () => void;
  reset: () => void;
}

function parseCounterStand(metadata: Record<string, unknown>): [number, number, number] {
  const sk = (metadata.shopkeeper as Record<string, unknown> | undefined)?.position as
    | Record<string, unknown>
    | undefined;
  if (sk && typeof sk.x === "number" && typeof sk.z === "number") {
    return [sk.x, 0, sk.z];
  }
  const cp = metadata.counterPosition;
  if (Array.isArray(cp) && cp.length >= 3) {
    return [Number(cp[0]), 0, Number(cp[2])];
  }
  return [-2.0, 0, 1.8];
}

function parseCounterTop(
  metadata: Record<string, unknown>,
  standPos: [number, number, number]
): [number, number, number] {
  const colliders = metadata.colliders;
  if (Array.isArray(colliders)) {
    const counter = colliders.find(
      (c) => (c as Record<string, unknown>).category === "billing_counter"
    ) as Record<string, unknown> | undefined;
    if (counter && typeof counter.centerX === "number" && typeof counter.centerZ === "number") {
      return [counter.centerX, 1.02, counter.centerZ];
    }
  }
  return [standPos[0], 1.02, standPos[2] + 0.55];
}

export const useShopkeeperStore = create<ShopkeeperState>((set, get) => ({
  phase: "idle",
  statusMessage: "At the counter, ready to help.",
  errorMessage: null,
  navGrid: null,
  counterStandPos: [-2.0, 0, 1.8],
  counterTopPos: [-2.0, 1.02, 2.35],
  activeHotspot: null,
  toProductPath: [],
  toCounterPath: [],
  carriedProduct: null,
  counterItems: [],

  initializeScene: (metadata) => {
    const grid = buildNavGrid(metadata);
    const standPos = parseCounterStand(metadata);
    const topPos = parseCounterTop(metadata, standPos);
    set({
      navGrid: grid,
      counterStandPos: standPos,
      counterTopPos: topPos,
      phase: "idle",
      statusMessage: "At the counter, ready to help.",
      errorMessage: null,
      activeHotspot: null,
      toProductPath: [],
      toCounterPath: [],
      carriedProduct: null,
    });
  },

  requestProductByName: (query, hotspots, currentPos) => {
    const trimmed = query.trim();
    if (!trimmed) {
      const msg = "Please enter a product name.";
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const state = get();
    if (state.phase !== "idle") {
      const msg = `Shopkeeper is currently busy (${state.statusMessage}).`;
      set({ errorMessage: msg });
      return { ok: false, message: msg };
    }

    if (!state.navGrid) {
      const msg = "Shop navigation map is still loading.";
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const qLower = trimmed.toLowerCase();
    const match = hotspots.find((hs) => {
      const p = hs.product;
      if (!p) return false;
      return (
        p.name.toLowerCase().includes(qLower) ||
        p.brand.toLowerCase().includes(qLower) ||
        p.category.toLowerCase().includes(qLower)
      );
    });

    if (!match || !match.product) {
      const msg = `"${trimmed}" was not found on any 3D shelf in this shop.`;
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const prod = match.product;
    if (!prod.isAvailable || (prod.availableQuantity !== undefined && prod.availableQuantity <= 0)) {
      const msg = `"${prod.name}" is currently out of stock / unavailable.`;
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const start = currentPos ?? state.counterStandPos;
    const pickupGoal: [number, number, number] =
      match.pickupPosition && match.pickupPosition.length === 3
        ? [match.pickupPosition[0], 0, match.pickupPosition[2]]
        : [match.position[0], 0, match.position[2] + 0.75];

    const toProd = findNavPath(state.navGrid, start, pickupGoal);
    if (!toProd.reachable || toProd.path.length === 0) {
      const msg = toProd.reason ?? `Cannot reach "${prod.name}" safely.`;
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const lastProdPt = toProd.path[toProd.path.length - 1];
    const backToCounter = findNavPath(state.navGrid, lastProdPt, state.counterStandPos);
    if (!backToCounter.reachable || backToCounter.path.length === 0) {
      const msg = backToCounter.reason ?? "Cannot find a return path to the counter.";
      set({ errorMessage: msg, statusMessage: msg });
      return { ok: false, message: msg };
    }

    const msg = `Walking to fetch ${prod.name}...`;
    set({
      phase: "navigating_to_product",
      statusMessage: msg,
      errorMessage: null,
      activeHotspot: match,
      toProductPath: toProd.path,
      toCounterPath: backToCounter.path,
      carriedProduct: null,
    });
    return { ok: true, message: msg };
  },

  onReachedProduct: () => {
    const prod = get().activeHotspot?.product;
    set({
      phase: "picking_up",
      statusMessage: `Picking up ${prod?.name ?? "product"} from shelf...`,
    });
  },

  onPickedUp: () => {
    const prod = get().activeHotspot?.product ?? null;
    set({
      phase: "returning_to_counter",
      carriedProduct: prod,
      statusMessage: `Carrying ${prod?.name ?? "product"} back to counter...`,
    });
  },

  onReturnedToCounter: () => {
    const prod = get().carriedProduct;
    set({
      phase: "placing_on_counter",
      statusMessage: `Placing ${prod?.name ?? "product"} on the counter...`,
    });
  },

  onPlacedOnCounter: () => {
    const state = get();
    const prod = state.carriedProduct;
    if (!prod) {
      set({
        phase: "idle",
        activeHotspot: null,
        statusMessage: "At the counter, ready to help.",
      });
      return;
    }

    const idx = state.counterItems.length;
    const offsetX = ((idx % 4) - 1.5) * 0.24;
    const offsetZ = Math.floor(idx / 4) * 0.22;
    const placePos: [number, number, number] = [
      Number((state.counterTopPos[0] + offsetX).toFixed(3)),
      state.counterTopPos[1],
      Number((state.counterTopPos[2] + offsetZ).toFixed(3)),
    ];

    set({
      phase: "idle",
      carriedProduct: null,
      activeHotspot: null,
      toProductPath: [],
      toCounterPath: [],
      counterItems: [
        ...state.counterItems,
        { key: `${prod.id}-${Date.now()}-${idx}`, product: prod, position: placePos },
      ],
      statusMessage: `Placed ${prod.name} (₹${prod.price}) on the counter!`,
    });
  },

  clearCounter: () => set({ counterItems: [] }),

  reset: () =>
    set({
      phase: "idle",
      statusMessage: "At the counter, ready to help.",
      errorMessage: null,
      activeHotspot: null,
      toProductPath: [],
      toCounterPath: [],
      carriedProduct: null,
      counterItems: [],
    }),
}));
