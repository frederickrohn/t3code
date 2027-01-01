import type { WoodlandSpriteId } from "./GardenWoodlandSprites";

export type GardenSetting = "woods" | "city";
export type GardenMoisture = "moist" | "drying" | "dry";
export type GardenBedSize = "small" | "expanded";
export type GardenStatusKind = "starting" | "tended" | "thriving" | "drying" | "thirsty";

export interface LivingGardenState {
  readonly version: 1;
  readonly setting: GardenSetting;
  readonly growthPoints: number;
  readonly lastTendedDayKey: string;
  readonly todayTendedDayKey: string;
  readonly todayGrowthCount: number;
  readonly lastObservedWorkMs: number;
  readonly pulledWeedSlotIds: ReadonlyArray<string>;
}

export interface GardenSlotVisual {
  readonly id: string;
  readonly row: 0 | 1;
  readonly col: 0 | 1 | 2;
  readonly sprite: WoodlandSpriteId | null;
  readonly isWeed: boolean;
  readonly isThirsty: boolean;
}

export interface DerivedGardenView {
  readonly setting: GardenSetting;
  readonly bedSize: GardenBedSize;
  readonly moisture: GardenMoisture;
  readonly idleDays: number;
  readonly growthPoints: number;
  readonly slots: ReadonlyArray<GardenSlotVisual>;
  readonly plantCount: number;
  readonly weedCount: number;
  readonly hasWildRootMushrooms: boolean;
  readonly hasLadybug: boolean;
  readonly hasFallenLeaves: boolean;
  readonly statusKind: GardenStatusKind;
}

const GARDEN_STORAGE_KEY = "garden:woodland-hollow:v1";
const MAX_DAILY_GROWTH_POINTS = 3;
const MAX_GROWTH_POINTS = 14;
const MS_PER_DAY = 86_400_000;

function toLocalDayKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayKeyToUtcMiddayMs(dayKey: string): number {
  const parts = dayKey.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return Date.now();
  }
  return Date.UTC(year, month - 1, day, 12, 0, 0);
}

export function createInitialGardenState(nowMs: number): LivingGardenState {
  const todayKey = toLocalDayKey(nowMs);
  return {
    version: 1,
    setting: "woods",
    growthPoints: 0,
    lastTendedDayKey: todayKey,
    todayTendedDayKey: todayKey,
    todayGrowthCount: 0,
    lastObservedWorkMs: nowMs,
    pulledWeedSlotIds: [],
  };
}

function computeIdleDays(state: LivingGardenState, nowMs: number): number {
  const todayKey = toLocalDayKey(nowMs);
  const diffDays = Math.round(
    (dayKeyToUtcMiddayMs(todayKey) - dayKeyToUtcMiddayMs(state.lastTendedDayKey)) / MS_PER_DAY,
  );
  return Math.max(0, diffDays);
}

export function tendGarden(state: LivingGardenState, nowMs: number): LivingGardenState {
  const todayKey = toLocalDayKey(nowMs);
  const sameDay = state.todayTendedDayKey === todayKey;
  const currentDayCount = sameDay ? state.todayGrowthCount : 0;
  const canGrowMoreToday = currentDayCount < MAX_DAILY_GROWTH_POINTS;
  const nextGrowthPoints = canGrowMoreToday
    ? Math.min(MAX_GROWTH_POINTS, state.growthPoints + 1)
    : state.growthPoints;

  return {
    ...state,
    growthPoints: nextGrowthPoints,
    lastTendedDayKey: todayKey,
    todayTendedDayKey: todayKey,
    todayGrowthCount: canGrowMoreToday ? currentDayCount + 1 : currentDayCount,
    pulledWeedSlotIds: [],
  };
}

export function syncGardenStateWithWork(
  state: LivingGardenState,
  latestWorkMs: number | null,
  nowMs: number,
): LivingGardenState {
  if (latestWorkMs === null || !Number.isFinite(latestWorkMs) || latestWorkMs <= 0) {
    return state;
  }
  if (latestWorkMs <= state.lastObservedWorkMs) {
    return state;
  }
  const tended = tendGarden(state, nowMs);
  return {
    ...tended,
    lastObservedWorkMs: latestWorkMs,
  };
}

export function pullWeedFromGarden(state: LivingGardenState, slotId: string): LivingGardenState {
  if (state.pulledWeedSlotIds.includes(slotId)) {
    return state;
  }
  return {
    ...state,
    pulledWeedSlotIds: [...state.pulledWeedSlotIds, slotId],
  };
}

interface SlotTemplate {
  readonly id: string;
  readonly row: 0 | 1;
  readonly col: 0 | 1 | 2;
  readonly sprite: WoodlandSpriteId | null;
}

function baseSlotsForGrowth(growthPoints: number): {
  readonly bedSize: GardenBedSize;
  readonly slots: ReadonlyArray<SlotTemplate>;
} {
  if (growthPoints <= 0) {
    return {
      bedSize: "small",
      slots: [
        { id: "r0c0", row: 0, col: 0, sprite: "seedMound" },
        { id: "r0c1", row: 0, col: 1, sprite: "sprout" },
        { id: "r0c2", row: 0, col: 2, sprite: null },
      ],
    };
  }
  if (growthPoints <= 2) {
    return {
      bedSize: "small",
      slots: [
        { id: "r0c0", row: 0, col: 0, sprite: "sprout" },
        { id: "r0c1", row: 0, col: 1, sprite: "youngBush" },
        { id: "r0c2", row: 0, col: 2, sprite: "seedMound" },
      ],
    };
  }
  if (growthPoints <= 5) {
    return {
      bedSize: "small",
      slots: [
        { id: "r0c0", row: 0, col: 0, sprite: "redBerryBush" },
        { id: "r0c1", row: 0, col: 1, sprite: "woodlandFern" },
        { id: "r0c2", row: 0, col: 2, sprite: "youngBush" },
      ],
    };
  }
  if (growthPoints <= 9) {
    return {
      bedSize: "expanded",
      slots: [
        { id: "r0c0", row: 0, col: 0, sprite: "redBerryBush" },
        { id: "r0c1", row: 0, col: 1, sprite: "woodlandFern" },
        { id: "r0c2", row: 0, col: 2, sprite: "blueberryBush" },
        { id: "r1c0", row: 1, col: 0, sprite: "redMushroomCluster" },
        { id: "r1c1", row: 1, col: 1, sprite: "sprout" },
        { id: "r1c2", row: 1, col: 2, sprite: "seedMound" },
      ],
    };
  }
  return {
    bedSize: "expanded",
    slots: [
      { id: "r0c0", row: 0, col: 0, sprite: "redBerryBush" },
      { id: "r0c1", row: 0, col: 1, sprite: "woodlandFern" },
      { id: "r0c2", row: 0, col: 2, sprite: "blueberryBush" },
      { id: "r1c0", row: 1, col: 0, sprite: "redMushroomCluster" },
      { id: "r1c1", row: 1, col: 1, sprite: "youngBush" },
      { id: "r1c2", row: 1, col: 2, sprite: "goldenMushroomCluster" },
    ],
  };
}

export function deriveGardenView(state: LivingGardenState, nowMs: number): DerivedGardenView {
  const idleDays = computeIdleDays(state, nowMs);
  const moisture: GardenMoisture = idleDays <= 1 ? "moist" : idleDays === 2 ? "drying" : "dry";
  const { bedSize, slots: rawSlots } = baseSlotsForGrowth(state.growthPoints);

  const targetWeedSlotIds = new Set<string>();
  if (idleDays >= 3) {
    const weedCandidates = bedSize === "small" ? ["r0c2", "r0c0"] : ["r0c2", "r1c0"];
    const weedTargetCount = idleDays >= 4 ? 2 : 1;
    for (const candidate of weedCandidates.slice(0, weedTargetCount)) {
      if (!state.pulledWeedSlotIds.includes(candidate)) {
        targetWeedSlotIds.add(candidate);
      }
    }
  }

  const slots: GardenSlotVisual[] = rawSlots.map((slot, index) => {
    if (targetWeedSlotIds.has(slot.id)) {
      return {
        id: slot.id,
        row: slot.row,
        col: slot.col,
        sprite: "tinyWeed",
        isWeed: true,
        isThirsty: false,
      };
    }

    const shouldDroop =
      slot.sprite !== null &&
      slot.sprite !== "seedMound" &&
      (idleDays >= 4 || (idleDays === 3 && index % 2 === 0));

    if (shouldDroop) {
      return {
        id: slot.id,
        row: slot.row,
        col: slot.col,
        sprite: "thirstyPlant",
        isWeed: false,
        isThirsty: true,
      };
    }

    return {
      id: slot.id,
      row: slot.row,
      col: slot.col,
      sprite: slot.sprite,
      isWeed: false,
      isThirsty: false,
    };
  });

  const weedCount = slots.filter((slot) => slot.isWeed).length;
  const plantCount = slots.filter((slot) => slot.sprite !== null && !slot.isWeed).length;

  let statusKind: GardenStatusKind;
  if (idleDays >= 3) {
    statusKind = "thirsty";
  } else if (idleDays === 2) {
    statusKind = "drying";
  } else if (state.growthPoints === 0) {
    statusKind = "starting";
  } else if (state.growthPoints >= 10) {
    statusKind = "thriving";
  } else {
    statusKind = "tended";
  }

  return {
    setting: state.setting,
    bedSize,
    moisture,
    idleDays,
    growthPoints: state.growthPoints,
    slots,
    plantCount,
    weedCount,
    hasWildRootMushrooms: state.growthPoints >= 6 && idleDays < 3,
    hasLadybug: state.growthPoints >= 10 && idleDays <= 1,
    hasFallenLeaves: idleDays >= 3,
    statusKind,
  };
}

const listeners = new Set<() => void>();
let cachedState: LivingGardenState | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readStoredGardenState(nowMs: number): LivingGardenState {
  const fallback = createInitialGardenState(nowMs);
  if (typeof window === "undefined") return fallback;

  const raw = window.localStorage.getItem(GARDEN_STORAGE_KEY);
  if (!raw) return fallback;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }

  if (!isRecord(parsed) || parsed["version"] !== 1) return fallback;

  const setting = parsed["setting"] === "city" ? "city" : "woods";
  const growthPoints =
    typeof parsed["growthPoints"] === "number" && Number.isFinite(parsed["growthPoints"])
      ? Math.max(0, Math.min(MAX_GROWTH_POINTS, Math.floor(parsed["growthPoints"])))
      : 0;
  const lastTendedDayKey =
    typeof parsed["lastTendedDayKey"] === "string"
      ? parsed["lastTendedDayKey"]
      : fallback.lastTendedDayKey;
  const todayTendedDayKey =
    typeof parsed["todayTendedDayKey"] === "string"
      ? parsed["todayTendedDayKey"]
      : lastTendedDayKey;
  const todayGrowthCount =
    typeof parsed["todayGrowthCount"] === "number" && Number.isFinite(parsed["todayGrowthCount"])
      ? Math.max(0, Math.floor(parsed["todayGrowthCount"]))
      : 0;
  const lastObservedWorkMs =
    typeof parsed["lastObservedWorkMs"] === "number" &&
    Number.isFinite(parsed["lastObservedWorkMs"])
      ? Math.max(0, parsed["lastObservedWorkMs"])
      : 0;
  const pulledWeedSlotIds = Array.isArray(parsed["pulledWeedSlotIds"])
    ? parsed["pulledWeedSlotIds"].filter((item): item is string => typeof item === "string")
    : [];

  return {
    version: 1,
    setting,
    growthPoints,
    lastTendedDayKey,
    todayTendedDayKey,
    todayGrowthCount,
    lastObservedWorkMs,
    pulledWeedSlotIds,
  };
}

function writeGardenState(next: LivingGardenState): void {
  cachedState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(GARDEN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota/private-mode storage rejections while keeping in-memory state live.
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

export function getGardenStateSnapshot(): LivingGardenState {
  if (cachedState === null) {
    cachedState = readStoredGardenState(Date.now());
  }
  return cachedState;
}

export function subscribeGardenState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function syncGardenStoreWithWork(latestWorkMs: number | null): void {
  const current = getGardenStateSnapshot();
  const next = syncGardenStateWithWork(current, latestWorkMs, Date.now());
  if (next !== current) {
    writeGardenState(next);
  }
}

export function pullGardenStoreWeed(slotId: string): void {
  const current = getGardenStateSnapshot();
  const next = pullWeedFromGarden(current, slotId);
  if (next !== current) {
    writeGardenState(next);
  }
}
