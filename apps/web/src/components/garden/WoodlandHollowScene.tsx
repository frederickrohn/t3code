import {
  WOODLAND_DAY_PALETTE,
  WOODLAND_SPRITE_GRIDS,
  pickWoodlandColor,
  type WoodlandSpriteId,
} from "./GardenWoodlandSprites";
import type { DerivedGardenView } from "./gardenBedState";

export type WoodlandSceneLayout = "large" | "panoramic";

const SCENE_H = 76;
const BASE_SCENE_W = 120;
const PANORAMIC_SCENE_W = 176;

interface SceneRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fill: string;
}

interface WeedHitTarget {
  readonly slotId: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface BuiltWoodlandScene {
  readonly width: number;
  readonly height: number;
  readonly rects: ReadonlyArray<SceneRect>;
  readonly weedTargets: ReadonlyArray<WeedHitTarget>;
}

function buildWoodlandHollowScene(
  view: DerivedGardenView,
  night: boolean,
  layout: WoodlandSceneLayout,
): BuiltWoodlandScene {
  const isPanoramic = layout === "panoramic";
  const sceneW = isPanoramic ? PANORAMIC_SCENE_W : BASE_SCENE_W;
  const dx = isPanoramic ? (PANORAMIC_SCENE_W - BASE_SCENE_W) / 2 : 0;
  const lanternX = 96 + dx;
  const lanternY = 36;

  const rects: SceneRect[] = [];
  const weedTargets: WeedHitTarget[] = [];
  let seq = 0;

  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    if (w <= 0 || h <= 0) return;
    seq += 1;
    rects.push({ id: `r${seq}`, x, y, w, h, fill });
  };

  const pick = (ch: string, x: number, y: number): string | undefined =>
    pickWoodlandColor(ch, x, y, night, lanternX, lanternY);

  const drawOval = (cx: number, cy: number, rx: number, ry: number, fill: string) => {
    for (let dy = -ry; dy <= ry; dy += 1) {
      const ratio = 1 - (dy * dy) / (ry * ry);
      if (ratio < 0) continue;
      const halfW = Math.floor(rx * Math.sqrt(ratio));
      if (halfW >= 0) {
        rect(cx - halfW, cy + dy, halfW * 2 + 1, 1, fill);
      }
    }
  };

  const drawCircle = (cx: number, cy: number, radius: number, fill: string) => {
    for (let dy = -radius; dy <= radius; dy += 1) {
      const halfW = Math.floor(Math.sqrt(radius * radius - dy * dy));
      if (halfW >= 0) {
        rect(cx - halfW, cy + dy, halfW * 2 + 1, 1, fill);
      }
    }
  };

  const drawSprite = (
    spriteId: WoodlandSpriteId,
    ox: number,
    oy: number,
    paletteOverride?: Readonly<Record<string, string>>,
    maxRows?: number,
  ) => {
    const grid = WOODLAND_SPRITE_GRIDS[spriteId];
    const rowLimit = maxRows === undefined ? grid.length : Math.min(grid.length, maxRows);
    for (let y = 0; y < rowLimit; y += 1) {
      const row = grid[y] ?? "";
      let runStart = -1;
      let runFill = "";
      for (let x = 0; x <= row.length; x += 1) {
        const ch = x < row.length ? (row[x] ?? ".") : ".";
        const fill =
          ch === "."
            ? ""
            : ((paletteOverride ? paletteOverride[ch] : pick(ch, ox + x, oy + y)) ?? "");
        if (fill === runFill) continue;
        if (runFill !== "" && runStart >= 0) {
          rect(ox + runStart, oy + y, x - runStart, 1, runFill);
        }
        runStart = fill === "" ? -1 : x;
        runFill = fill;
      }
    }
  };

  const paintLitRect = (x: number, y: number, w: number, h: number, ch: string) => {
    if (!night) {
      const fill = WOODLAND_DAY_PALETTE[ch];
      if (fill) rect(x, y, w, h, fill);
      return;
    }
    for (let yy = y; yy < y + h; yy += 1) {
      let runStart = x;
      let runFill = pick(ch, x, yy) ?? "";
      for (let xx = x + 1; xx <= x + w; xx += 1) {
        const fill = xx < x + w ? (pick(ch, xx, yy) ?? "") : "";
        if (fill === runFill) continue;
        if (runFill !== "") {
          rect(runStart, yy, xx - runStart, 1, runFill);
        }
        runStart = xx;
        runFill = fill;
      }
    }
  };

  const isDry = view.moisture === "dry";
  const isDrying = view.moisture === "drying";
  const isSmall = view.bedSize === "small";

  // 1. Intimate sky glimpse centered directly over the clearing
  if (!night) {
    rect(0, 0, sceneW, 38, isDry ? "#C5D2CC" : "#CDE4DC");
    rect(0, 12, sceneW, 26, isDry ? "#D5DDD6" : "#E1EFE5");
    rect(54 + dx, 6, 11, 3, "#FAF8F4");
    rect(57 + dx, 5, 5, 1, "#FAF8F4");
  } else {
    rect(0, 0, sceneW, 38, "#0D1522");
    rect(0, 14, sceneW, 24, "#132031");
    rect(49 + dx, 8, 1, 1, "#E2E8F0");
    rect(60 + dx, 5, 1, 1, "#F7D97E");
    rect(69 + dx, 9, 1, 1, "#CBD5E1");
    rect(64 + dx, 13, 1, 1, "#94A3B8");
    rect(53 + dx, 7, 4, 4, "#F7D97E");
    rect(55 + dx, 7, 3, 3, "#0D1522");
  }

  // 2. Dense multi-layered forest wall immediately behind the hollow (extends across panoramic wings)
  const deepWood = night ? "#0B1618" : "#1A3227";
  const farTree = night ? "#0F1E20" : "#223E31";
  const midTree = night ? "#142728" : "#2B4D3B";
  const nearTree = night ? "#1A3230" : "#345C41";
  const farTrunk = night ? "#19171C" : "#38251E";
  const midTrunk = night ? "#241E22" : "#4E3428";

  if (isPanoramic) {
    // Deep shadowy forest backdrop filling the left & right wings completely
    rect(0, 0, dx + 20, 42, deepWood);
    rect(sceneW - (dx + 20), 0, dx + 20, 42, deepWood);
  }

  const backPines: ReadonlyArray<readonly [number, number, number]> = [
    ...(isPanoramic
      ? ([
          [2, 0, 18],
          [14, 2, 18],
          [26, 3, 18],
          [132, 3, 18],
          [144, 2, 18],
          [156, 0, 18],
        ] as const)
      : []),
    [14 + dx, 2, 18],
    [26 + dx, 4, 17],
    [38 + dx, 11, 15],
    [49 + dx, 16, 14],
    [60 + dx, 15, 14],
    [70 + dx, 10, 16],
    [82 + dx, 4, 17],
    [94 + dx, 2, 18],
  ];
  for (const [px, py, pw] of backPines) {
    const cx = px + Math.floor(pw / 2);
    rect(cx - 1, py, 3, 3, farTree);
    rect(cx - 3, py + 3, 7, 4, farTree);
    rect(cx - 5, py + 7, 11, 6, farTree);
    rect(cx - 7, py + 13, 15, 18, deepWood);
  }

  const bgTrunks: ReadonlyArray<readonly [number, number, number]> = [
    ...(isPanoramic
      ? ([
          [13, 10, 5],
          [24, 12, 4],
          [34, 14, 4],
          [138, 14, 4],
          [148, 12, 4],
          [158, 10, 5],
        ] as const)
      : []),
    [15 + dx, 14, 4],
    [24 + dx, 17, 4],
    [34 + dx, 19, 3],
    [44 + dx, 22, 3],
    [55 + dx, 23, 3],
    [66 + dx, 22, 3],
    [77 + dx, 19, 4],
    [87 + dx, 16, 4],
    [97 + dx, 14, 4],
  ];
  for (const [tx, ty, tw] of bgTrunks) {
    rect(tx, ty, tw, 30, farTrunk);
    rect(tx, ty, 1, 30, midTrunk);
  }

  const bushClusters: ReadonlyArray<readonly [number, number, number, number, string]> = [
    ...(isPanoramic
      ? ([
          [8, 36, 16, 11, deepWood],
          [22, 35, 15, 10, midTree],
          [154, 35, 15, 10, midTree],
          [168, 36, 16, 11, deepWood],
        ] as const)
      : []),
    [10 + dx, 34, 14, 10, midTree],
    [22 + dx, 32, 13, 9, nearTree],
    [35 + dx, 31, 13, 8, midTree],
    [48 + dx, 30, 14, 7, midTree],
    [62 + dx, 30, 14, 7, nearTree],
    [76 + dx, 31, 13, 8, midTree],
    [89 + dx, 32, 14, 9, nearTree],
    [102 + dx, 34, 14, 10, midTree],
  ];
  for (const [bx, by, rx, ry, col] of bushClusters) {
    drawOval(bx, by, rx, ry, col);
  }

  const bushHi = night ? "#22403A" : "#4A7C59";
  const bushHighlights: ReadonlyArray<readonly [number, number, number]> = [
    [18 + dx, 28, 6],
    [31 + dx, 27, 6],
    [46 + dx, 27, 5],
    [60 + dx, 26, 7],
    [77 + dx, 27, 6],
    [90 + dx, 28, 5],
  ];
  for (const [hx, hy, hw] of bushHighlights) {
    rect(hx, hy, hw, 2, bushHi);
  }

  // 3. Deep shady forest floor + small cozy sunlit mossy pocket in the center
  const deepFloor = night ? "#101D1F" : "#223B2E";
  const midFloor = night ? "#182A2A" : "#345C41";
  const pocketFloor = night ? "#1F3533" : isDry ? "#4A6D4E" : "#4A7C59";
  const sunlitMoss = night ? "#2A4742" : isDry ? "#6A885E" : "#69A16F";

  rect(0, 37, sceneW, SCENE_H - 37, deepFloor);
  drawOval(60 + dx, 54, isPanoramic ? 49 : 45, 17, midFloor);
  drawOval(58 + dx, 55, 35, 13, pocketFloor);
  drawOval(58 + dx, 55, 24, 9, sunlitMoss);

  const stoneMain = night ? "#42505D" : "#7D8B96";
  const stoneHi = night ? "#5B6C7A" : "#B8C4CC";
  const stoneOut = night ? "#11161C" : "#1F2421";
  const drawStone = (sx: number, sy: number, sw: number, sh: number) => {
    rect(sx, sy, sw, sh, stoneOut);
    rect(sx + 1, sy + 1, sw - 2, sh - 2, stoneMain);
    rect(sx + 1, sy + 1, sw - 3, 1, stoneHi);
  };
  drawStone(54 + dx, 68, 9, 4);
  drawStone(62 + dx, 72, 8, 4);

  const mossLight = night ? "#375A52" : "#78B27E";
  const floorSpecs: ReadonlyArray<readonly [number, number]> = [
    [29 + dx, 59],
    [34 + dx, 63],
    [42 + dx, 65],
    [76 + dx, 64],
    [85 + dx, 60],
    [47 + dx, 67],
    [71 + dx, 66],
    [35 + dx, 48],
    [83 + dx, 48],
  ];
  for (const [fx, fy] of floorSpecs) {
    rect(fx, fy, 2, 1, mossLight);
    rect(fx + 1, fy - 1, 1, 1, mossLight);
  }
  drawStone(24 + dx, 41, 7, 5);
  rect(25 + dx, 41, 4, 1, mossLight);
  drawStone(87 + dx, 43, 6, 4);
  rect(88 + dx, 43, 3, 1, mossLight);

  // Extra cozy forest-wing vignettes in panoramic mode (mossy log + signpost on left, boulders + mushrooms on right)
  if (isPanoramic) {
    // Left forest wing: mossy fallen log + wooden trail signpost
    paintLitRect(15, 58, 22, 6, "O");
    paintLitRect(16, 59, 20, 1, "b");
    paintLitRect(16, 60, 20, 3, "B");
    paintLitRect(20, 61, 12, 1, "d");
    paintLitRect(17, 58, 5, 2, "G");
    paintLitRect(18, 58, 3, 1, "g");
    drawSprite("signpost", 21, 43);

    // Right forest wing: mossy woodland boulder + wild toadstool cluster under the deep pines
    drawStone(146, 53, 11, 7);
    rect(147, 53, 7, 2, mossLight);
    paintLitRect(142, 60, 6, 3, "O");
    paintLitRect(143, 61, 4, 1, "R");
    paintLitRect(144, 61, 1, 1, "W");
    paintLitRect(144, 63, 2, 2, "C");
    paintLitRect(152, 62, 5, 3, "O");
    paintLitRect(153, 63, 3, 1, "Y");
    paintLitRect(154, 65, 1, 2, "C");
  }

  if (view.hasFallenLeaves) {
    const dryLeaves: ReadonlyArray<readonly [number, number, string]> = [
      [32 + dx, 57, "#C48928"],
      [39 + dx, 62, "#C85A3B"],
      [48 + dx, 65, "#E0A943"],
      [69 + dx, 64, "#C48928"],
      [79 + dx, 59, "#C85A3B"],
      [84 + dx, 64, "#E0A943"],
      [28 + dx, 50, "#C48928"],
      [76 + dx, 49, "#C85A3B"],
      [45 + dx, 38, "#E0A943"],
    ];
    for (const [lx, ly, col] of dryLeaves) {
      rect(lx, ly, 2, 1, night ? "#6B4E2E" : col);
      rect(lx + 1, ly + 1, 1, 1, night ? "#463428" : "#8C5A3C");
    }
  }

  // 4. Stepped sunlight shaft (day) or stepped circular lantern light pool (night)
  if (!night && !isDry) {
    const beamAlpha = isDrying ? "0.05" : "0.08";
    const secondAlpha = isDrying ? "0.03" : "0.06";
    for (let y = 9; y < 62; y += 1) {
      const shift = Math.floor((y - 9) * 0.24);
      rect(52 + dx - shift, y, 9, 1, `rgba(247, 217, 126, ${beamAlpha})`);
      rect(64 + dx - shift, y, 5, 1, `rgba(247, 217, 126, ${secondAlpha})`);
    }
  } else if (night) {
    drawCircle(lanternX, lanternY + 4, 36, "rgba(224,169,67,0.06)");
    drawCircle(lanternX, lanternY + 4, 25, "rgba(224,169,67,0.09)");
    drawCircle(lanternX, lanternY + 4, 15, "rgba(247,217,126,0.14)");
    drawCircle(lanternX, lanternY + 4, 7, "rgba(255,248,204,0.19)");
  }

  // 5. Cedar raised bed (compact 3x1 on Day 1 -> expanded 3x2 as you work)
  const bedW = isSmall ? 50 : 54;
  const soilW = bedW - 6;
  const soilH = isSmall ? 14 : 22;
  const bedX = (isSmall ? 35 : 33) + dx;
  const bedY = isSmall ? 44 : 37;
  const soilX = bedX + 3;

  paintLitRect(bedX, bedY, bedW, soilH + 7, "O");
  paintLitRect(bedX + 1, bedY + 1, bedW - 2, 1, "b");
  paintLitRect(bedX + 1, bedY + 2, bedW - 2, 1, "B");
  paintLitRect(bedX + 1, bedY + 3, 2, soilH, "B");
  paintLitRect(bedX + 1, bedY + 3, 1, soilH, "b");
  paintLitRect(bedX + bedW - 3, bedY + 3, 2, soilH, "B");
  paintLitRect(bedX + bedW - 2, bedY + 3, 1, soilH, "w");

  const soilMainCh = isDry ? "n" : isDrying ? "m" : "D";
  const soilTopCh = isDry ? "N" : isDrying ? "D" : "d";
  paintLitRect(soilX, bedY + 3, soilW, soilH, soilMainCh);
  paintLitRect(soilX, bedY + 3, soilW, 1, soilTopCh);

  for (let i = 0; i < 16; i += 1) {
    const sx = soilX + 2 + ((i * 11) % (soilW - 4));
    const sy = bedY + 5 + ((i * 7) % (soilH - 3));
    const speckCh = isDry ? (i % 2 === 0 ? "B" : "b") : i % 3 === 0 ? "d" : "m";
    paintLitRect(sx, sy, 1, 1, speckCh);
  }
  if (isDry) {
    paintLitRect(soilX + 7, bedY + 7, 3, 1, "D");
    paintLitRect(soilX + 9, bedY + 8, 2, 1, "D");
    if (!isSmall) {
      paintLitRect(soilX + 29, bedY + 13, 4, 1, "D");
      paintLitRect(soilX + 32, bedY + 14, 2, 1, "D");
    }
  }

  const frontY = bedY + 3 + soilH;
  paintLitRect(bedX + 1, frontY, bedW - 2, 1, "b");
  paintLitRect(bedX + 1, frontY + 1, bedW - 2, 1, "B");
  paintLitRect(bedX + 1, frontY + 2, bedW - 2, 1, "w");
  paintLitRect(bedX + Math.floor(bedW / 3), frontY, 1, 3, "D");
  paintLitRect(bedX + Math.floor((bedW * 2) / 3), frontY, 1, 3, "D");
  paintLitRect(bedX + 2, frontY + 2, 3, 1, "G");
  paintLitRect(bedX + 3, frontY + 1, 2, 1, "g");

  // Render plants rooted inside the cedar bed
  const colStep = isSmall ? 14 : 16;
  const colOffset = isSmall ? 1 : 0;
  for (const slot of view.slots) {
    if (slot.sprite === null) continue;
    const px = soilX + colOffset + slot.col * colStep;
    const py = isSmall
      ? slot.sprite === "seedMound"
        ? bedY + 1
        : bedY - 1
      : slot.row === 0
        ? bedY - 5
        : slot.sprite === "youngBush"
          ? bedY + 8
          : bedY + 9;
    drawSprite(slot.sprite, px, py, undefined, 15);
    if (slot.isWeed) {
      weedTargets.push({
        slotId: slot.id,
        x: px + 2,
        y: py + 4,
        w: 12,
        h: 11,
      });
    }
  }

  if (view.hasLadybug) {
    const lx = bedX + bedW - 10;
    const ly = frontY - 1;
    paintLitRect(lx, ly, 4, 3, "O");
    paintLitRect(lx + 1, ly + 1, 2, 1, "R");
    paintLitRect(lx + 1, ly, 1, 1, "r");
  }

  // 6. Mossy tree stump + watering can on left
  paintLitRect(17 + dx, 55, 11, 7, "O");
  paintLitRect(18 + dx, 56, 9, 2, "b");
  paintLitRect(20 + dx, 56, 5, 1, "F");
  paintLitRect(18 + dx, 58, 9, 3, "B");
  paintLitRect(20 + dx, 58, 1, 3, "d");
  paintLitRect(24 + dx, 58, 1, 3, "d");
  paintLitRect(18 + dx, 60, 2, 1, "G");
  drawSprite("wateringCan", 15 + dx, 44);

  if (view.hasWildRootMushrooms) {
    paintLitRect(99 + dx, 60, 5, 3, "O");
    paintLitRect(100 + dx, 61, 3, 1, "R");
    paintLitRect(101 + dx, 61, 1, 1, "W");
    paintLitRect(101 + dx, 63, 1, 2, "C");
  }

  // 7. Tapered ancient framing trees, gnarled oak branch + lantern, and cozy overhanging canopy
  const barkOut = night ? "#0B0F14" : "#1F2421";
  const barkDark = night ? "#1C1619" : "#442B1F";
  const barkMid = night ? "#292023" : "#5C3D2E";
  const barkHi = night ? "#3B2D2D" : "#7E5638";
  const barkLanternRim = "#A8744A";

  // In panoramic mode, a mid-right woodland oak anchors the clearing edge and holds the lantern branch
  if (isPanoramic) {
    const oakX = 109 + dx;
    for (let y = 10; y < 65; y += 1) {
      const w = y > 52 ? 8 + Math.floor((y - 52) / 4) : 7;
      rect(oakX, y, w, 1, barkDark);
      rect(oakX - 1, y, 1, 1, barkOut);
      rect(oakX + w, y, 1, 1, barkOut);
      rect(oakX + 2, y, 2, 1, barkMid);
      const rimCol = night && y >= 22 && y <= 55 ? barkLanternRim : barkHi;
      rect(oakX, y, 2, 1, rimCol);
    }
    rect(oakX - 4, 62, 14, 4, barkDark);
    rect(oakX - 4, 61, 5, 1, barkOut);
  }

  // Left edge giant framing trunk
  for (let y = 0; y < SCENE_H; y += 1) {
    let w = 9;
    if (y < 16) w = 11 - Math.floor(y / 6);
    else if (y > 54) w = 9 + Math.floor((y - 54) / 3);
    rect(0, y, w, 1, barkDark);
    rect(w, y, 1, 1, barkOut);
    rect(2, y, Math.max(2, w - 5), 1, barkMid);
    if (y >= 16 && y <= 58) rect(w - 2, y, 2, 1, barkHi);
  }
  rect(4, 24, 1, 9, barkOut);
  rect(6, 40, 1, 7, barkOut);
  rect(2, 51, 1, 8, barkOut);
  rect(8, 39, 2, 5, night ? "#1E3835" : "#4A7C59");
  rect(9, 40, 1, 3, night ? "#2E524A" : "#78B27E");
  rect(9, 50, 4, 2, barkOut);
  rect(10, 50, 2, 1, night ? "#8C7046" : "#E0A943");
  rect(11, 65, 6, 5, barkDark);
  rect(14, 68, 6, 4, barkDark);
  rect(11, 64, 6, 1, barkOut);
  rect(16, 67, 4, 1, barkOut);
  rect(11, 65, 4, 2, barkHi);

  // Right edge giant framing trunk
  for (let y = 0; y < SCENE_H; y += 1) {
    let w = 9;
    if (y < 16) w = 11 - Math.floor(y / 6);
    else if (y > 54) w = 9 + Math.floor((y - 54) / 3);
    const tx = sceneW - w;
    rect(tx, y, w, 1, barkDark);
    rect(tx - 1, y, 1, 1, barkOut);
    rect(tx + 3, y, Math.max(2, w - 5), 1, barkMid);
    const rimCol = !isPanoramic && night && y >= 22 && y <= 56 ? barkLanternRim : barkHi;
    if (y >= 16 && y <= 58) rect(tx, y, 2, 1, rimCol);
  }
  rect(sceneW - 5, 26, 1, 8, barkOut);
  rect(sceneW - 4, 46, 1, 7, barkOut);
  rect(sceneW - 9, 48, 2, 5, night ? "#274940" : "#4A7C59");
  rect(sceneW - 9, 49, 1, 3, night ? "#40705E" : "#78B27E");
  rect(sceneW - 17, 65, 7, 6, barkDark);
  rect(sceneW - 21, 68, 6, 4, barkDark);
  rect(sceneW - 17, 64, 6, 1, barkOut);
  rect(sceneW - 21, 67, 4, 1, barkOut);
  rect(sceneW - 16, 65, 4, 2, night ? "#624E4B" : barkHi);

  // Gnarled oak branch holding the hanging lantern right beside the bed
  const brTop = night ? "#9D6843" : "#C28E68";
  const brMid = night ? "#6A4834" : "#8C5A3C";
  const brDark = night ? "#422E24" : "#5C3D2E";
  rect(102 + dx, 26, 9, 5, barkOut);
  rect(102 + dx, 27, 9, 3, brMid);
  rect(103 + dx, 27, 8, 1, brTop);
  rect(93 + dx, 28, 12, 4, barkOut);
  rect(94 + dx, 29, 11, 2, brMid);
  rect(94 + dx, 29, 10, 1, brTop);
  rect(96 + dx, 30, 8, 1, brDark);
  rect(100 + dx, 25, 4, 2, night ? "#22403C" : "#4A7C59");
  rect(101 + dx, 24, 2, 1, night ? "#335B52" : "#78B27E");

  const lanternPalette = night
    ? { ...WOODLAND_DAY_PALETTE, Y: "#F7D97E", y: "#FFF8CC" }
    : { ...WOODLAND_DAY_PALETTE, Y: "#D6C39B", y: "#EFE4C8" };
  drawSprite("lantern", 88 + dx, 30, lanternPalette);

  // Tight overhanging leafy canopy (extends across full panoramic width while keeping the central skylight cozy!)
  const canOut = night ? "#0A1014" : "#1F2421";
  const canDeep = night ? "#0F1C1E" : "#1D3629";
  const canMid = night ? "#172B2B" : "#2D503A";
  const canLit = night ? "#22403C" : "#4A7C59";
  const canSun = night ? "#335B52" : "#78B27E";

  const canopyBlobs: ReadonlyArray<readonly [number, number, number, number, string]> = [
    ...(isPanoramic
      ? ([
          [8, 8, 22, 15, canOut],
          [26, 8, 18, 13, canOut],
          [150, 8, 18, 13, canOut],
          [168, 8, 22, 15, canOut],
          [12, 22, 12, 8, canOut],
          [164, 22, 12, 8, canOut],
        ] as const)
      : []),
    [6 + dx, 7, 19, 14, canOut],
    [24 + dx, 6, 17, 12, canOut],
    [40 + dx, 2, 13, 8, canOut],
    [80 + dx, 2, 13, 8, canOut],
    [96 + dx, 6, 17, 12, canOut],
    [114 + dx, 7, 19, 14, canOut],
    [11 + dx, 20, 11, 8, canOut],
    [109 + dx, 20, 11, 8, canOut],

    ...(isPanoramic
      ? ([
          [8, 7, 21, 14, canDeep],
          [26, 7, 17, 12, canDeep],
          [150, 7, 17, 12, canDeep],
          [168, 7, 21, 14, canDeep],
          [12, 21, 11, 7, canDeep],
          [164, 21, 11, 7, canDeep],
        ] as const)
      : []),
    [6 + dx, 6, 18, 13, canDeep],
    [24 + dx, 5, 16, 11, canDeep],
    [40 + dx, 1, 12, 7, canDeep],
    [80 + dx, 1, 12, 7, canDeep],
    [96 + dx, 5, 16, 11, canDeep],
    [114 + dx, 6, 18, 13, canDeep],
    [11 + dx, 19, 10, 7, canDeep],
    [109 + dx, 19, 10, 7, canDeep],

    ...(isPanoramic
      ? ([
          [10, 4, 17, 10, canMid],
          [28, 4, 14, 9, canMid],
          [148, 4, 14, 9, canMid],
          [166, 4, 17, 10, canMid],
          [13, 18, 9, 5, canMid],
          [163, 18, 9, 5, canMid],
        ] as const)
      : []),
    [8 + dx, 4, 15, 10, canMid],
    [25 + dx, 3, 13, 8, canMid],
    [41 + dx, 0, 10, 6, canMid],
    [79 + dx, 0, 10, 6, canMid],
    [95 + dx, 3, 13, 8, canMid],
    [112 + dx, 4, 15, 10, canMid],
    [12 + dx, 17, 8, 5, canMid],
    [108 + dx, 17, 8, 5, canMid],

    [30 + dx, 4, 7, 4, canLit],
    [43 + dx, 2, 6, 4, canLit],
    [77 + dx, 2, 6, 4, canLit],
    [90 + dx, 4, 7, 4, canLit],
    [15 + dx, 14, 5, 3, canLit],
    [105 + dx, 14, 5, 3, canLit],
  ];
  for (const [cx, cy, rx, ry, col] of canopyBlobs) {
    drawOval(cx, cy, rx, ry, col);
  }

  const canopySparkles: ReadonlyArray<readonly [number, number]> = [
    [35 + dx, 7],
    [36 + dx, 8],
    [46 + dx, 5],
    [47 + dx, 4],
    [73 + dx, 5],
    [74 + dx, 4],
    [84 + dx, 7],
    [85 + dx, 8],
    [19 + dx, 16],
    [101 + dx, 16],
    [15 + dx, 22],
    [105 + dx, 22],
  ];
  for (const [sx, sy] of canopySparkles) {
    rect(sx, sy, 2, 1, canSun);
  }

  // Foreground dark corner fern fronds framing the bottom corners
  const fgLeaf = night ? "#0E1C1E" : "#1C3528";
  const fgHi = night ? "#1C3534" : "#345C41";
  rect(0, 70, 23, 6, fgLeaf);
  rect(16, 68, 6, 3, fgLeaf);
  rect(20, 71, 6, 5, fgLeaf);
  rect(14, 69, 4, 1, fgHi);
  rect(21, 72, 3, 1, fgHi);
  rect(sceneW - 23, 70, 23, 6, fgLeaf);
  rect(sceneW - 22, 68, 6, 3, fgLeaf);
  rect(sceneW - 26, 71, 6, 5, fgLeaf);
  rect(sceneW - 18, 69, 4, 1, fgHi);
  rect(sceneW - 24, 72, 3, 1, fgHi);

  // Night fireflies drifting among the dark woods & ferns
  if (night) {
    const fireflies: ReadonlyArray<readonly [number, number]> = [
      ...(isPanoramic
        ? ([
            [18, 35],
            [33, 47],
            [151, 34],
            [159, 45],
          ] as const)
        : []),
      [21 + dx, 30],
      [31 + dx, 23],
      [45 + dx, 26],
      [74 + dx, 22],
      [83 + dx, 28],
      [29 + dx, 61],
    ];
    for (const [fx, fy] of fireflies) {
      rect(fx, fy, 1, 1, "#FFF0A8");
      if ((fx + fy) % 2 === 0) {
        rect(fx - 1, fy, 1, 1, "rgba(247,217,126,0.28)");
        rect(fx + 1, fy, 1, 1, "rgba(247,217,126,0.28)");
        rect(fx, fy - 1, 1, 1, "rgba(247,217,126,0.28)");
        rect(fx, fy + 1, 1, 1, "rgba(247,217,126,0.28)");
      }
    }
  }

  return { width: sceneW, height: SCENE_H, rects, weedTargets };
}

export function WoodlandHollowScene({
  view,
  night,
  layout = "panoramic",
  ariaLabel,
  weedLabel,
  onPullWeed,
}: {
  readonly view: DerivedGardenView;
  readonly night: boolean;
  readonly layout?: WoodlandSceneLayout;
  readonly ariaLabel: string;
  readonly weedLabel: string;
  readonly onPullWeed: (slotId: string) => void;
}) {
  const scene = buildWoodlandHollowScene(view, night, layout);

  return (
    <svg
      viewBox={`0 0 ${scene.width} ${scene.height}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={ariaLabel}
      className="block h-auto w-full select-none [image-rendering:pixelated]"
    >
      {scene.rects.map((item) => (
        <rect key={item.id} x={item.x} y={item.y} width={item.w} height={item.h} fill={item.fill} />
      ))}
      {scene.weedTargets.map((target) => (
        <g
          key={target.slotId}
          role="button"
          tabIndex={0}
          aria-label={weedLabel}
          className="cursor-pointer outline-none"
          onClick={() => onPullWeed(target.slotId)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onPullWeed(target.slotId);
            }
          }}
        >
          <title>{weedLabel}</title>
          <rect x={target.x} y={target.y} width={target.w} height={target.h} fill="transparent" />
        </g>
      ))}
    </svg>
  );
}
