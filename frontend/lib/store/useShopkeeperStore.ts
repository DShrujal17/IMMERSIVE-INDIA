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

export interface ShopkeeperChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface ShopkeeperState {
  phase: ShopkeeperPhase;
  statusMessage: string;
  errorMessage: string | null;
  navGrid: NavGridData | null;
  counterStandPos: [number, number, number];
  counterTopPos: [number, number, number];
  counterCustomerDir: 1 | -1;
  activeHotspot: HotspotItemResponse | null;
  toProductPath: [number, number, number][];
  toCounterPath: [number, number, number][];
  carriedProduct: Product | null;
  counterItems: CounterPlacedItem[];
  chatMessages: ShopkeeperChatMessage[];

  initializeScene: (metadata: Record<string, unknown>) => void;
  initChatWelcome: (shopName: string) => void;
  appendChatMessage: (msg: ShopkeeperChatMessage) => void;
  requestProductByName: (
    query: string,
    hotspots: HotspotItemResponse[],
    currentPos?: [number, number, number],
    productId?: string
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

function findBestHotspotMatch(
  query: string,
  hotspots: HotspotItemResponse[],
  productId?: string
): HotspotItemResponse | undefined {
  if (productId) {
    const exactById = hotspots.find((hs) => hs.product?.id === productId);
    if (exactById) return exactById;
  }

  const qLower = query.trim().toLowerCase();
  const qTokens = qLower.split(/\s+/).filter((t) => t.length > 1);

  let bestMatch: HotspotItemResponse | undefined;
  let bestScore = -1;

  for (const hs of hotspots) {
    const p = hs.product;
    if (!p) continue;

    const name = p.name.toLowerCase();
    const brand = (p.brand ?? "").toLowerCase();
    const category = (p.category ?? "").toLowerCase();
    const size = (p.packageSize ?? "").toLowerCase();
    const desc = (p.description ?? "").toLowerCase();
    const combined = `${brand} ${name} ${size} ${desc} ${category}`.trim();

    let score = 0;
    if (name === qLower && brand && qLower.includes(brand)) {
      score = 120;
    } else if (name === qLower) {
      score = 100;
    } else if (name.includes(qLower) || qLower.includes(name)) {
      score = 70;
    } else if (combined.includes(qLower)) {
      score = 50;
    }

    if (qTokens.length > 0) {
      const matchedTokens = qTokens.filter((t) => combined.includes(t)).length;
      score += Math.round((matchedTokens / qTokens.length) * 45);
    }

    if (score === 0) continue;

    const inStock =
      p.isAvailable && (p.availableQuantity === undefined || p.availableQuantity > 0);
    if (inStock) score += 200;

    if (score > bestScore) {
      bestScore = score;
      bestMatch = hs;
    }
  }

  return bestMatch;
}

function parseCounterTop(
  metadata: Record<string, unknown>,
  standPos: [number, number, number]
): { pos: [number, number, number]; customerDir: 1 | -1 } {
  const colliders = metadata.colliders;
  if (Array.isArray(colliders)) {
    const counter = colliders.find(
      (c) => (c as Record<string, unknown>).category === "billing_counter"
    ) as Record<string, unknown> | undefined;
    if (counter && typeof counter.centerX === "number" && typeof counter.centerZ === "number") {
      const halfD = typeof counter.halfD === "number" ? counter.halfD : 0.32;
      const customerDir: 1 | -1 = standPos[2] > counter.centerZ ? -1 : 1;
      const frontZ = Number((counter.centerZ + customerDir * Math.min(halfD * 0.72, 0.23)).toFixed(3));
      const surfaceY = typeof counter.height === "number" ? counter.height : 0.94;
      return {
        pos: [Number(counter.centerX.toFixed(3)), surfaceY, frontZ],
        customerDir,
      };
    }
  }
  return { pos: [standPos[0], 0.94, standPos[2] + 0.55], customerDir: 1 };
}

export const useShopkeeperStore = create<ShopkeeperState>((set, get) => ({
  phase: "idle",
  statusMessage: "At the counter, ready to help.",
  errorMessage: null,
  navGrid: null,
  counterStandPos: [-2.0, 0, 1.8],
  counterTopPos: [-2.0, 0.94, 2.35],
  counterCustomerDir: 1,
  activeHotspot: null,
  toProductPath: [],
  toCounterPath: [],
  carriedProduct: null,
  counterItems: [],
  chatMessages: [],

  initChatWelcome: (shopName) => {
    if (get().chatMessages.length > 0) return;
    set({
      chatMessages: [
        {
          id: "welcome",
          role: "assistant",
          text: `Namaste! Welcome to ${shopName}. Ask me for any product, price, or offer in English or Hindi.`,
        },
      ],
    });
  },

  appendChatMessage: (msg) =>
    set((state) => ({
      chatMessages: [...state.chatMessages, msg],
    })),

  initializeScene: (metadata) => {
    const grid = buildNavGrid(metadata);
    const standPos = parseCounterStand(metadata);
    const { pos: topPos, customerDir } = parseCounterTop(metadata, standPos);
    set({
      navGrid: grid,
      counterStandPos: standPos,
      counterTopPos: topPos,
      counterCustomerDir: customerDir,
      phase: "idle",
      statusMessage: "At the counter, ready to help.",
      errorMessage: null,
      activeHotspot: null,
      toProductPath: [],
      toCounterPath: [],
      carriedProduct: null,
    });
  },

  requestProductByName: (query, hotspots, currentPos, productId) => {
    const trimmed = query.trim();
    if (!trimmed && !productId) {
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

    const match = findBestHotspotMatch(trimmed, hotspots, productId);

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
        : [match.position[0], 0, match.position[2]];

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
    const dir = state.counterCustomerDir;
    const slots: [number, number][] = [
      [0.02, 0],
      [0.23, 0],
      [-0.56, -0.05 * dir],
      [0.02, 0.12 * dir],
      [0.23, 0.12 * dir],
      [-0.56, 0.09 * dir],
    ];
    const [offsetX, offsetZ] = slots[idx % slots.length];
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
      chatMessages: [],
    }),
}));
