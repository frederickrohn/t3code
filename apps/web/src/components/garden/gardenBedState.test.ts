import { describe, expect, it } from "vite-plus/test";

import {
  createInitialGardenState,
  deriveGardenView,
  pullWeedFromGarden,
  syncGardenStateWithWork,
  tendGarden,
} from "./gardenBedState";

const DAY_1 = Date.UTC(2027, 0, 1, 20, 0, 0);
const MS_DAY = 86_400_000;

describe("gardenBedState", () => {
  it("starts small on Day 1 and expands to 3x2 across steady work days with a daily growth cap", () => {
    let state = createInitialGardenState(DAY_1);
    const day1View = deriveGardenView(state, DAY_1);
    expect(day1View.bedSize).toBe("small");
    expect(day1View.statusKind).toBe("starting");
    expect(day1View.moisture).toBe("moist");
    expect(day1View.slots.map((slot) => slot.sprite)).toEqual(["seedMound", "sprout", null]);

    // Soft daily cap prevents maxing out the garden on day 1
    for (let i = 0; i < 6; i += 1) {
      state = tendGarden(state, DAY_1 + i * 60_000);
    }
    expect(state.growthPoints).toBe(3);
    expect(deriveGardenView(state, DAY_1).bedSize).toBe("small");

    // Work across subsequent days expands the bed and unlocks woodland companions
    const day2 = DAY_1 + MS_DAY;
    for (let i = 0; i < 3; i += 1) {
      state = tendGarden(state, day2 + i * 60_000);
    }
    expect(state.growthPoints).toBe(6);
    const expandedView = deriveGardenView(state, day2);
    expect(expandedView.bedSize).toBe("expanded");
    expect(expandedView.hasWildRootMushrooms).toBe(true);

    const day3 = DAY_1 + 2 * MS_DAY;
    for (let i = 0; i < 3; i += 1) {
      state = tendGarden(state, day3 + i * 60_000);
    }
    const day4 = DAY_1 + 3 * MS_DAY;
    state = tendGarden(state, day4);
    const thrivingView = deriveGardenView(state, day4);
    expect(thrivingView.statusKind).toBe("thriving");
    expect(thrivingView.hasLadybug).toBe(true);
    expect(thrivingView.slots.map((slot) => slot.sprite)).toEqual([
      "redBerryBush",
      "woodlandFern",
      "blueberryBush",
      "redMushroomCluster",
      "youngBush",
      "goldenMushroomCluster",
    ]);
  });

  it("gently dries out and sprouts pullable weeds after idle days without losing growth", () => {
    let state = createInitialGardenState(DAY_1);
    for (let day = 0; day < 4; day += 1) {
      for (let i = 0; i < 3; i += 1) {
        state = tendGarden(state, DAY_1 + day * MS_DAY + i * 60_000);
      }
    }
    const lastWorked = DAY_1 + 3 * MS_DAY;
    const savedPoints = state.growthPoints;

    expect(deriveGardenView(state, lastWorked + 2 * MS_DAY).moisture).toBe("drying");

    const idle4View = deriveGardenView(state, lastWorked + 4 * MS_DAY);
    expect(idle4View.moisture).toBe("dry");
    expect(idle4View.statusKind).toBe("thirsty");
    expect(idle4View.hasFallenLeaves).toBe(true);
    expect(idle4View.weedCount).toBe(2);

    // Pulling a weed clears it immediately
    const weedSlot = idle4View.slots.find((slot) => slot.isWeed);
    expect(weedSlot).toBeDefined();
    state = pullWeedFromGarden(state, weedSlot!.id);
    expect(deriveGardenView(state, lastWorked + 4 * MS_DAY).weedCount).toBe(1);

    // Pre-existing older threads don't falsely advance Day 1, while the first new message tends immediately
    const fresh = createInitialGardenState(DAY_1);
    expect(syncGardenStateWithWork(fresh, DAY_1 - 60_000, DAY_1).growthPoints).toBe(0);
    expect(syncGardenStateWithWork(fresh, DAY_1 + 1_000, DAY_1 + 1_000).growthPoints).toBe(1);

    // Returning to work restores moisture and plants without losing growth progress
    state = syncGardenStateWithWork(state, lastWorked, lastWorked);
    const returnDay = lastWorked + 5 * MS_DAY;
    state = syncGardenStateWithWork(state, returnDay, returnDay);
    const recoveredView = deriveGardenView(state, returnDay);
    expect(recoveredView.moisture).toBe("moist");
    expect(recoveredView.weedCount).toBe(0);
    expect(recoveredView.growthPoints).toBeGreaterThanOrEqual(savedPoints);
  });
});
