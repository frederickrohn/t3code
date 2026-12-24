import type { SVGProps } from "react";

const GARDEN_PALETTE: Readonly<Record<string, string>> = {
  O: "#1F2421",
  W: "#FAF8F4",
  G: "#4A7C59",
  g: "#78B27E",
  R: "#D94E41",
  r: "#F28474",
  T: "#C85A3B",
  B: "#8C5A3C",
  b: "#C28E68",
  Y: "#E0A943",
  P: "#F4A4B8",
  S: "#B8C4CC",
  s: "#7D8B96",
  D: "#5C3D2E",
};

interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly fill: string;
}

function compileGrid(grid: ReadonlyArray<string>): ReadonlyArray<PixelRect> {
  const rects: PixelRect[] = [];
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y] ?? "";
    for (let x = 0; x < row.length; x += 1) {
      const fill = GARDEN_PALETTE[row[x] ?? ""];
      if (fill) {
        rects.push({ x, y, fill });
      }
    }
  }
  return rects;
}

const TOMATO_PLANT_RECTS = compileGrid([
  ".......OO.......",
  "......ObO..OO...",
  "...OO.ObO.OggO..",
  "..OggOObOOGGGO..",
  "...OOGGbOGGGO...",
  "....OORRGGO.....",
  "...OORrRGOOO....",
  "...OORRRbOggO...",
  "....OOOGbOGGO...",
  ".....OGGbORRO...",
  "....OORRbORrRO..",
  "....OORRbORRO...",
  ".....OOObOOO....",
  "....OODDDDOO....",
  "...ODDDDDDDDO...",
  "....OOOOOOOO....",
]);

const GARDEN_HUT_RECTS = compileGrid([
  "......OOOO......",
  "....OOTTTTOO....",
  "...OTTTTTTTTO...",
  "..OTTTTTTTTTTO..",
  ".OOTTTTTTTTTTOO.",
  "..ObbbbbbbbbbO..",
  "..ObOObbbbWWbO..",
  "..ObODbbbbWWbO..",
  "..ObODbbbbbbbO..",
  "..ObODbbbbbbbO..",
  "..ObbbbbbbbbbO..",
  ".gOOOOOOOOOOOOg.",
  ".GggDGDgDGDggGG.",
  "ODDDDDDDDDDDDDDO",
  ".OOOOOOOOOOOOOO.",
  "................",
]);

const FLOWER_RECTS = compileGrid([
  "......OOOO......",
  ".....OPPPPO.....",
  "...OOOPPPPOOO...",
  "..OPPPOYYOPPPO..",
  "..OPPPYYYYPPPO..",
  "...OOOPYYPOOO...",
  "....OPPPPPPO....",
  ".....OOGGOO.....",
  "...OO..GO..OO...",
  "..OggO.GO.OggO..",
  "...OGGOGGOGGO...",
  ".....OOGGOO.....",
  "....OTTTTTTO....",
  ".....OTTTTO.....",
  ".....OTTTTO.....",
  "......OOOO......",
]);

const MINI_TROWEL_RECTS = compileGrid([
  "...........OOO..",
  "..........ObbO..",
  ".........ObbbO..",
  "........ObbbO...",
  ".......ObbOO....",
  "......OOsO......",
  ".....OOsO.......",
  "....OOSSOO......",
  "...OSSSSSSO.....",
  "..OSSSSSsSO.....",
  "..OSSSSsSO......",
  ".OSSSSsSO.......",
  ".OSSSSsO........",
  ".OOSssO.........",
  "..OOOO..........",
  "................",
]);

const SPROUT_RECTS = compileGrid([
  "................",
  "................",
  "....OOO...OOO...",
  "...OggGO.OGggO..",
  "..OgGGGO.OGGGgO.",
  "..OGGGGO.OGGGGO.",
  "...OOGGOGGGOO...",
  ".....OOGGOO.....",
  ".......GO.......",
  ".......GO.......",
  ".......GO.......",
  "....OODDDDOO....",
  "...ODDDDDDDDO...",
  "..ODDDDDDDDDDO..",
  "...OOOOOOOOOO...",
  "................",
]);

const WATERING_CAN_RECTS = compileGrid([
  "................",
  ".....OOOOOO.....",
  "....O......O....",
  "...O.OOOOOO.O...",
  "..O.OGGGGGGO.O..",
  ".OO.OGGGGGGO..O.",
  "OggOGGGGGGGGOO..",
  ".OO.OGGGGGGGGO..",
  "....OGGGGGGGGO..",
  "....OGGGGGGGGO..",
  "....OGGGGGGGGO..",
  "....OGGGGGGGGO..",
  ".....OOOOOOOO...",
  "................",
  "................",
  "................",
]);

function PixelSprite({
  rects,
  ...props
}: SVGProps<SVGSVGElement> & { readonly rects: ReadonlyArray<PixelRect> }) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" {...props}>
      {rects.map((rect) => (
        <rect
          key={`${rect.x}:${rect.y}`}
          x={rect.x}
          y={rect.y}
          width={1}
          height={1}
          fill={rect.fill}
        />
      ))}
    </svg>
  );
}

export function GardenTomatoIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={TOMATO_PLANT_RECTS} {...props} />;
}

export function GardenHutIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={GARDEN_HUT_RECTS} {...props} />;
}

export function GardenFlowerIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={FLOWER_RECTS} {...props} />;
}

export function GardenTrowelIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={MINI_TROWEL_RECTS} {...props} />;
}

export function GardenSproutIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={SPROUT_RECTS} {...props} />;
}

export function GardenWateringCanIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={WATERING_CAN_RECTS} {...props} />;
}
