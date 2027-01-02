export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface OrientedCollider {
  id: string;
  label: string;
  category: string;
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
  rotationYRad: number;
}

export interface NavGridData {
  cellSize: number;
  cols: number;
  rows: number;
  minX: number;
  minZ: number;
  walkable: Uint8Array; // 1 = walkable, 0 = blocked
  roomBounds: RoomBounds;
  colliders: OrientedCollider[];
}

export interface PathResult {
  reachable: boolean;
  path: [number, number, number][];
  reason?: string;
}

const DEFAULT_CELL_SIZE = 0.25;
const SHOPKEEPER_RADIUS = 0.30;

export function parseRoomBounds(metadata: Record<string, unknown>): RoomBounds {
  const rb = metadata.roomBounds as Record<string, unknown> | undefined;
  if (rb && typeof rb.minX === "number" && typeof rb.maxX === "number") {
    return {
      minX: rb.minX,
      maxX: rb.maxX,
      minZ: typeof rb.minZ === "number" ? rb.minZ : -4.5,
      maxZ: typeof rb.maxZ === "number" ? rb.maxZ : 4.5,
    };
  }
  const wb = metadata.walkBounds as Record<string, unknown> | undefined;
  if (wb && typeof wb.minX === "number" && typeof wb.maxX === "number") {
    return {
      minX: wb.minX - 0.5,
      maxX: wb.maxX + 0.5,
      minZ: (typeof wb.minZ === "number" ? wb.minZ : -3.5) - 0.5,
      maxZ: (typeof wb.maxZ === "number" ? wb.maxZ : 3.5) + 0.5,
    };
  }
  return { minX: -4.2, maxX: 4.2, minZ: -4.5, maxZ: 4.5 };
}

export function parseColliders(metadata: Record<string, unknown>): OrientedCollider[] {
  const raw = metadata.colliders;
  if (Array.isArray(raw)) {
    return raw
      .map((item, idx) => {
        const c = item as Record<string, unknown>;
        return {
          id: String(c.id ?? `col_${idx}`),
          label: String(c.label ?? "Obstacle"),
          category: String(c.category ?? "obstacle"),
          centerX: Number(c.centerX ?? 0),
          centerZ: Number(c.centerZ ?? 0),
          halfW: Math.max(0.05, Number(c.halfW ?? 0.3)),
          halfD: Math.max(0.05, Number(c.halfD ?? 0.3)),
          rotationYRad: Number(c.rotationYRad ?? 0),
        };
      })
      .filter((c) => c.category !== "shopkeeper");
  }
  return [];
}

function isPointBlockedByCollider(
  x: number,
  z: number,
  col: OrientedCollider,
  radius: number
): boolean {
  const dx = x - col.centerX;
  const dz = z - col.centerZ;
  const cos = Math.cos(-col.rotationYRad);
  const sin = Math.sin(-col.rotationYRad);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) <= col.halfW + radius &&
    Math.abs(localZ) <= col.halfD + radius
  );
}

export function buildNavGrid(
  metadata: Record<string, unknown>,
  cellSize: number = DEFAULT_CELL_SIZE
): NavGridData {
  const roomBounds = parseRoomBounds(metadata);
  const colliders = parseColliders(metadata);

  const width = Math.max(2, roomBounds.maxX - roomBounds.minX);
  const depth = Math.max(2, roomBounds.maxZ - roomBounds.minZ);
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(depth / cellSize);
  const walkable = new Uint8Array(cols * rows);

  const wallMargin = 0.28;
  for (let r = 0; r < rows; r++) {
    const wz = roomBounds.minZ + (r + 0.5) * cellSize;
    for (let c = 0; c < cols; c++) {
      const wx = roomBounds.minX + (c + 0.5) * cellSize;
      const idx = r * cols + c;

      if (
        wx < roomBounds.minX + wallMargin ||
        wx > roomBounds.maxX - wallMargin ||
        wz < roomBounds.minZ + wallMargin ||
        wz > roomBounds.maxZ - wallMargin
      ) {
        walkable[idx] = 0;
        continue;
      }

      const blocked = colliders.some((col) =>
        isPointBlockedByCollider(wx, wz, col, SHOPKEEPER_RADIUS)
      );
      walkable[idx] = blocked ? 0 : 1;
    }
  }

  return {
    cellSize,
    cols,
    rows,
    minX: roomBounds.minX,
    minZ: roomBounds.minZ,
    walkable,
    roomBounds,
    colliders,
  };
}

function worldToGrid(grid: NavGridData, x: number, z: number): [number, number] {
  const c = Math.max(
    0,
    Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize))
  );
  const r = Math.max(
    0,
    Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize))
  );
  return [c, r];
}

function gridToWorld(
  grid: NavGridData,
  c: number,
  r: number
): [number, number, number] {
  return [
    Number((grid.minX + (c + 0.5) * grid.cellSize).toFixed(3)),
    0,
    Number((grid.minZ + (r + 0.5) * grid.cellSize).toFixed(3)),
  ];
}

function computeReachableSet(
  grid: NavGridData,
  startC: number,
  startR: number
): Uint8Array {
  const total = grid.cols * grid.rows;
  const reachable = new Uint8Array(total);
  const startIdx = startR * grid.cols + startC;
  if (grid.walkable[startIdx] !== 1) {
    return reachable;
  }

  const queue: number[] = [startIdx];
  reachable[startIdx] = 1;
  let head = 0;

  const orthoAndDiag: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  while (head < queue.length) {
    const cur = queue[head++];
    const cr = Math.floor(cur / grid.cols);
    const cc = cur % grid.cols;

    for (const [dc, dr] of orthoAndDiag) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (reachable[nIdx] || grid.walkable[nIdx] !== 1) continue;
      if (dc !== 0 && dr !== 0) {
        if (
          grid.walkable[cr * grid.cols + nc] !== 1 ||
          grid.walkable[nr * grid.cols + cc] !== 1
        ) {
          continue;
        }
      }
      reachable[nIdx] = 1;
      queue.push(nIdx);
    }
  }

  return reachable;
}

function findNearestReachable(
  grid: NavGridData,
  reachable: Uint8Array,
  targetC: number,
  targetR: number,
  maxRadiusCells: number = 14
): [number, number] | null {
  if (reachable[targetR * grid.cols + targetC] === 1) {
    return [targetC, targetR];
  }

  let best: [number, number] | null = null;
  let bestDist = Infinity;

  for (let dr = -maxRadiusCells; dr <= maxRadiusCells; dr++) {
    for (let dc = -maxRadiusCells; dc <= maxRadiusCells; dc++) {
      const nc = targetC + dc;
      const nr = targetR + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      if (reachable[nr * grid.cols + nc] !== 1) continue;
      const d = dc * dc + dr * dr;
      if (d < bestDist) {
        bestDist = d;
        best = [nc, nr];
      }
    }
  }
  return best;
}

function findNearestWalkable(
  grid: NavGridData,
  startC: number,
  startR: number,
  maxRadiusCells: number = 8
): [number, number] | null {
  if (grid.walkable[startR * grid.cols + startC] === 1) {
    return [startC, startR];
  }

  let best: [number, number] | null = null;
  let bestDist = Infinity;

  for (let dr = -maxRadiusCells; dr <= maxRadiusCells; dr++) {
    for (let dc = -maxRadiusCells; dc <= maxRadiusCells; dc++) {
      const nc = startC + dc;
      const nr = startR + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      if (grid.walkable[nr * grid.cols + nc] !== 1) continue;
      const d = dc * dc + dr * dr;
      if (d < bestDist) {
        bestDist = d;
        best = [nc, nr];
      }
    }
  }
  return best;
}

function hasLineOfSight(
  grid: NavGridData,
  a: [number, number, number],
  b: [number, number, number]
): boolean {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(2, Math.ceil(dist / (grid.cellSize * 0.45)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a[0] + dx * t;
    const z = a[2] + dz * t;
    const [c, r] = worldToGrid(grid, x, z);
    if (grid.walkable[r * grid.cols + c] !== 1) {
      return false;
    }
  }
  return true;
}

function smoothPath(
  grid: NavGridData,
  raw: [number, number, number][]
): [number, number, number][] {
  if (raw.length <= 2) return raw;
  const smoothed: [number, number, number][] = [raw[0]];
  let currentIdx = 0;

  while (currentIdx < raw.length - 1) {
    let farthest = currentIdx + 1;
    for (let j = raw.length - 1; j > currentIdx + 1; j--) {
      if (hasLineOfSight(grid, raw[currentIdx], raw[j])) {
        farthest = j;
        break;
      }
    }
    smoothed.push(raw[farthest]);
    currentIdx = farthest;
  }
  return smoothed;
}

export function findNavPath(
  grid: NavGridData,
  startWorld: [number, number, number],
  goalWorld: [number, number, number]
): PathResult {
  const [sc0, sr0] = worldToGrid(grid, startWorld[0], startWorld[2]);
  const [gc0, gr0] = worldToGrid(grid, goalWorld[0], goalWorld[2]);

  const startCell = findNearestWalkable(grid, sc0, sr0, 10);

  if (!startCell) {
    return {
      reachable: false,
      path: [],
      reason: "Shopkeeper starting position is blocked by an obstacle.",
    };
  }

  const reachable = computeReachableSet(grid, startCell[0], startCell[1]);
  const goalCell = findNearestReachable(grid, reachable, gc0, gr0, 16);

  if (!goalCell) {
    return {
      reachable: false,
      path: [],
      reason: "Product location is blocked and unreachable on the shop floor.",
    };
  }

  const total = grid.cols * grid.rows;
  const startIdx = startCell[1] * grid.cols + startCell[0];
  const goalIdx = goalCell[1] * grid.cols + goalCell[0];

  if (startIdx === goalIdx) {
    return { reachable: true, path: [gridToWorld(grid, goalCell[0], goalCell[1])] };
  }

  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const openSet = new Set<number>([startIdx]);

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalCell[0] - startCell[0], goalCell[1] - startCell[1]);

  const dirs: [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  while (openSet.size > 0) {
    let current = -1;
    let bestF = Infinity;
    for (const idx of openSet) {
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
      }
    }

    if (current === goalIdx) {
      const cells: [number, number, number][] = [];
      let cur = current;
      while (cur !== -1) {
        const cr = Math.floor(cur / grid.cols);
        const cc = cur % grid.cols;
        cells.push(gridToWorld(grid, cc, cr));
        cur = cameFrom[cur];
      }
      cells.reverse();
      return { reachable: true, path: smoothPath(grid, cells) };
    }

    openSet.delete(current);
    closed[current] = 1;

    const cr = Math.floor(current / grid.cols);
    const cc = current % grid.cols;

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] || grid.walkable[nIdx] !== 1) continue;

      // Prevent diagonal corner-cutting through blocked orthogonal neighbors
      if (dc !== 0 && dr !== 0) {
        if (
          grid.walkable[cr * grid.cols + nc] !== 1 ||
          grid.walkable[nr * grid.cols + cc] !== 1
        ) {
          continue;
        }
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalCell[0] - nc, goalCell[1] - nr);
        openSet.add(nIdx);
      }
    }
  }

  return {
    reachable: false,
    path: [],
    reason: "No walkable floor path exists to this product.",
  };
}

export function canCustomerStandAt(
  grid: NavGridData,
  x: number,
  z: number,
  radius: number = 0.34
): boolean {
  const margin = 0.42;
  if (
    x < grid.roomBounds.minX + margin ||
    x > grid.roomBounds.maxX - margin ||
    z < grid.roomBounds.minZ + margin ||
    z > grid.roomBounds.maxZ - margin
  ) {
    return false;
  }

  return !grid.colliders.some((col) =>
    isPointBlockedByCollider(x, z, col, radius)
  );
}

export function getNavDebugCells(grid: NavGridData): {
  walkableCells: [number, number, number][];
  blockedCells: [number, number, number][];
} {
  const walkableCells: [number, number, number][] = [];
  const blockedCells: [number, number, number][] = [];
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const pos = gridToWorld(grid, c, r);
      if (grid.walkable[r * grid.cols + c] === 1) {
        walkableCells.push(pos);
      } else {
        blockedCells.push(pos);
      }
    }
  }
  return { walkableCells, blockedCells };
}
