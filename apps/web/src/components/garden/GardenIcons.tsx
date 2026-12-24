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
  E: "#345C41",
  d: "#442B1F",
  m: "#805840",
  k: "#68747E",
  C: "#FAF3E6",
  c: "#E2D5BE",
  t: "#9E402A",
  y: "#F7D97E",
  A: "#C48928",
  z: "#68747E",
  F: "#F2C49B",
  w: "#7E5638",
  U: "#5AA3D0",
  u: "#A6D8F4",
  V: "#3B7CA8",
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
  "................",
  "..OOOOO.........",
  ".OTTTTTTOOO.....",
  "OTtTTTTTTTtOOOO.",
  "OOOOOOOOOOtTTTtO",
  ".OBbBwwwwwwOOOOO",
  ".OBbwwgGwwwBwBO.",
  ".OBbwgGGgwOsOBO.",
  ".OBbwOrTTOsSOBO.",
  ".OBbwOTtTOOsOBO.",
  ".OBOOOOOOOOOOBO.",
  ".OBbbbbbbbbbbBO.",
  ".OBBddddddddBBO.",
  ".gBBDDDDDDDDBBg.",
  "ODDDDDDDDDDDDDDO",
  ".OOOOOOOOOOOOOO.",
]);

const GARDENER_RECTS = compileGrid([
  "....OOOOOO......",
  "...OyYYYYAO.....",
  "...OTTTTTtO.....",
  ".OOyYYYYYYAOO...",
  "OyYAYYAYYAYYAO..",
  ".OOOBbbbbBOOO...",
  "...OFOFFOFO.O...",
  "...OFFFFFFOgGO..",
  "...OOFFFFOORrRO.",
  "..OCGCCCCGORRRO.",
  "..OCYGGGGYCFFO..",
  "..OFOGGGGEOOO...",
  "...OGGGGGEO.....",
  "...OGGOOGEO.....",
  "..OBBDOOBBDO....",
  "...OOO..OOO.....",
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

export function GardenShedIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={GARDEN_HUT_RECTS} {...props} />;
}

export function GardenGardenerIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={GARDENER_RECTS} {...props} />;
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

const SHEARS_RECTS = compileGrid([
  "................",
  "...OO......OO...",
  "..OSSOO..OOSSO..",
  "..OSsSO..OSsSO..",
  "...OSsSOOSsSO...",
  "....OSssSsSO....",
  ".....OOkskO.....",
  "......OOkO......",
  ".....OOTTOO.....",
  "....OTtOOTtO....",
  "...OTtO..OTtO...",
  "..OTtO....OTtO..",
  "..OTO......OTO..",
  "..OO........OO..",
  "................",
  "................",
]);

const SEED_PACKET_RECTS = compileGrid([
  "................",
  "...OOOOOOOOOO...",
  "..OCCCCCCCCCCO..",
  "..OCGGGGGGGGCO..",
  "..OCCCCCCCCCCO..",
  "..OCCgGCCCgGCO..",
  "..OCCGGGCGGCCO..",
  "..OCCCCGGCCCCO..",
  "..OCCCCGGCCCCO..",
  "..OCCCCGGCCCCO..",
  "..OCCCDDDDCCCO..",
  "..OCCDDDDDDCCO..",
  "..OCCCCCCCCCCO..",
  "..OccccccccccO..",
  "...OOOOOOOOOO...",
  "................",
]);

const WILTED_LEAF_RECTS = compileGrid([
  "................",
  ".......OOO......",
  ".....OOAAAO.....",
  "....OAAYYAAO....",
  "...OAAOAAYYAO...",
  "...OAO.OAAYYO...",
  "...OO...OAAYO...",
  "........OAAAO...",
  ".......OAAAO....",
  "......OAAAO.....",
  ".....OADDO......",
  "....OADDO.......",
  "....OADO........",
  ".....OO.........",
  "................",
  "................",
]);

const LADYBUG_RECTS = compileGrid([
  "................",
  "....O......O....",
  ".....O.OO.O.....",
  ".....OOOOOO.....",
  "...OORrOOrROO...",
  "..OORROOORRRRO..",
  ".OORrROOORrRROO.",
  ".OORROOOORORROO.",
  "..OORROOORRRRO..",
  ".OORORROORrRROO.",
  "..OORROOORRRRO..",
  "...OORROORROO...",
  "....OOROOORO....",
  ".....OOOOOO.....",
  "................",
  "................",
]);

const SIGNPOST_RECTS = compileGrid([
  "......OOO.......",
  ".....ObbBO......",
  "..OOOOOOOOOOO...",
  ".ObbbbbbbbbbBO..",
  ".ObBbbbbbbbBBO..",
  "..OOOOOOOOOOO...",
  ".....ObbBO......",
  "...OOOOOOOOOOO..",
  "..ObbbbbbbbbbBO.",
  "..ObbbbbbbbbBBO.",
  "...OOOOOOOOOOO..",
  ".....ObbBO......",
  "....gObbBOg.....",
  "...gGObbBOGg....",
  "..OODDDDDDDDOO..",
  "...OOOOOOOOOO...",
]);

const WHEELBARROW_RECTS = compileGrid([
  "................",
  "................",
  "............OO..",
  "...........ObBO.",
  "..OOOOOOOOObBO..",
  ".OGggGGGGGObO...",
  ".OGGGGGGGGOO....",
  "..OGGGGGEEO.....",
  "...OEEEEEO......",
  "....OOOOOOO.....",
  "...OOsSO..OBO...",
  "..OsSOOsO.OBO...",
  "..OsSOOsO..OO...",
  "...OOsSO........",
  "....OOO.........",
  "................",
]);

const TERRACOTTA_POT_RECTS = compileGrid([
  "................",
  "................",
  "................",
  "....OOOOOOOO....",
  "...ODDDDDDDDO...",
  "..OOOOOOOOOOOO..",
  "..OTTTTTTTTTtO..",
  "..OTTTTTTTTTtO..",
  "...OOTTTTTtOO...",
  "...OTTTTTTTtO...",
  "...OTTTTTTTtO...",
  "....OTTTTTtO....",
  "....OTTTTTtO....",
  ".....OOOOOO.....",
  "................",
  "................",
]);

const LANTERN_RECTS = compileGrid([
  "......OOOO......",
  ".....O....O.....",
  "....OOOOOOOO....",
  "...OzzzzzzzzO...",
  "....OOOOOOOO....",
  "....OzYYYYzO....",
  "....OzYyyYzO....",
  "....OzYyyYzO....",
  "....OzYyyYzO....",
  "....OzYYYYzO....",
  "....OOOOOOOO....",
  "...OzzzzzzzzO...",
  "....OOOOOOOO....",
  "................",
  "................",
  "................",
]);

export function GardenShearsIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={SHEARS_RECTS} {...props} />;
}

export function GardenSeedPacketIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={SEED_PACKET_RECTS} {...props} />;
}

export function GardenWiltedLeafIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={WILTED_LEAF_RECTS} {...props} />;
}

export function GardenLadybugIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={LADYBUG_RECTS} {...props} />;
}

export function GardenSignpostIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={SIGNPOST_RECTS} {...props} />;
}

export function GardenWheelbarrowIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={WHEELBARROW_RECTS} {...props} />;
}

export function GardenPotIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={TERRACOTTA_POT_RECTS} {...props} />;
}

export function GardenLanternIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={LANTERN_RECTS} {...props} />;
}

const DEWDROP_RECTS = compileGrid([
  "................",
  ".......OO.......",
  "......OuuO......",
  ".....OuUUO......",
  "....OuUUUUO.....",
  "...OuWUUUUUO....",
  "...OuWUUUUUO....",
  "..OuUUUUUUUVO...",
  "..OUUUUUUUUVO...",
  "..OUUUUUUUUVO...",
  "..OVUUUUUUVVO...",
  "...OVVVVVVVO....",
  "....OOVVVOO.....",
  "......OOOO......",
  "................",
  "................",
]);

const FROG_RECTS = compileGrid([
  "................",
  "................",
  "................",
  "....OOO..OOO....",
  "...OgWO..OgWO...",
  "...OgOO..OgOO...",
  "..OOgGGGGGGgOO..",
  ".OgGGGGGGGGGGgO.",
  ".OGGGOOOOOOGGGO.",
  ".OGGCCCCCCCCGGO.",
  ".OECCCCCCCCCCEO.",
  "..OOECCCCCCEOO..",
  ".OgEOOEEEEOOEgO.",
  ".OGGO......OGGO.",
  "..OO........OO..",
  "................",
]);

export function GardenDewdropIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={DEWDROP_RECTS} {...props} />;
}

export function GardenFrogIcon(props: SVGProps<SVGSVGElement>) {
  return <PixelSprite rects={FROG_RECTS} {...props} />;
}

const DIGGING_TROWEL_FRAMES: ReadonlyArray<{
  readonly id: string;
  readonly rects: ReadonlyArray<PixelRect>;
}> = [
  {
    id: "f0",
    rects: compileGrid([
      "...............OO.",
      "..............ObBO",
      ".............ObbBO",
      "............ObbBO.",
      "...........ObbBO..",
      "..........OOBOO...",
      ".........OskO.....",
      "........OsSO......",
      "..OO...OsSSO..OO..",
      ".OggO..OSSkO.OggO.",
      "..OGGO.OsSkO.OGGO.",
      "...OEO..OsO...OGO.",
      "....OG...O....OGO.",
      "...OODDDDDDDDDGOO.",
      "..ODmmDDmDDDDmDDO.",
      ".ODmDDDDmDDDDDmDO.",
      "..OddddddddddddO..",
      "...OOOOOOOOOOOO...",
    ]),
  },
  {
    id: "f1",
    rects: compileGrid([
      "..................",
      "..............OO..",
      ".............ObBO.",
      "............ObbBO.",
      "...........ObbBO..",
      "..........ObbBO...",
      ".........OOBOO....",
      "........OskO......",
      "..OO...OsSO...OO..",
      ".OggO.OsSSO..OggO.",
      "..OGGOOSSkO..OGGO.",
      "...OEOSsSkO...OGO.",
      "....OGOsKO.d..OGO.",
      "...OODDkO.OmdDGOO.",
      "..ODmmDDmDDDDmDDO.",
      ".ODmDDDDmDDDDDmDO.",
      "..OddddddddddddO..",
      "...OOOOOOOOOOOO...",
    ]),
  },
  {
    id: "f2",
    rects: compileGrid([
      "..............OO..",
      ".............ObBO.",
      "............ObbBO.",
      "...........ObbBO..",
      "..........ObbBO...",
      ".........OOBOO....",
      "........OskO..d...",
      "..OO...OsSO.......",
      ".OggO.OsSSO..m.OO.",
      "..OGGOOSSkO...OggO",
      "...OEOSsSkO...OGGO",
      "....OGOsO......OGO",
      "....OG.O....d..OGO",
      "...OODDDDDDDDDGOO.",
      "..ODmmDDmDDDDmDDO.",
      ".ODmDDDDmDDDDDmDO.",
      "..OddddddddddddO..",
      "...OOOOOOOOOOOO...",
    ]),
  },
  {
    id: "f3",
    rects: compileGrid([
      "...............OO.",
      "..............ObBO",
      ".............ObbBO",
      "............ObbBO.",
      "...........ObbBO..",
      "..........OOBOO...",
      ".........OskO.....",
      "..OO....OsSO..OO..",
      ".OggO..OsSSO.OggO.",
      "..OGGO.OSSkO.OGGO.",
      "...OEO.OsSkO..OGO.",
      "....OG..OsO...OGO.",
      "....OG...O....OGO.",
      "...OODDDDDDDDDGOO.",
      "..ODmmDDmDDDDmDDO.",
      ".ODmDDDDmDDDDDmDO.",
      "..OddddddddddddO..",
      "...OOOOOOOOOOOO...",
    ]),
  },
];

const DIGGING_KEYFRAMES_CSS = `
@keyframes garden-dig-f0{0%,24.99%{opacity:1}25%,100%{opacity:0}}
@keyframes garden-dig-f1{0%,24.99%{opacity:0}25%,49.99%{opacity:1}50%,100%{opacity:0}}
@keyframes garden-dig-f2{0%,49.99%{opacity:0}50%,74.99%{opacity:1}75%,100%{opacity:0}}
@keyframes garden-dig-f3{0%,74.99%{opacity:0}75%,100%{opacity:1}}
@media (prefers-reduced-motion: reduce){[data-garden-dig]{animation:none!important}[data-garden-dig="f0"]{opacity:1}[data-garden-dig="f1"],[data-garden-dig="f2"],[data-garden-dig="f3"]{opacity:0}}
`;

export function GardenDiggingAnimation(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 18 18" shapeRendering="crispEdges" {...props}>
      <style>{DIGGING_KEYFRAMES_CSS}</style>
      {DIGGING_TROWEL_FRAMES.map((frame) => (
        <g
          key={frame.id}
          data-garden-dig={frame.id}
          style={{
            animation: `garden-dig-${frame.id} 0.96s steps(1) infinite`,
          }}
        >
          {frame.rects.map((rect) => (
            <rect
              key={`${rect.x}:${rect.y}`}
              x={rect.x}
              y={rect.y}
              width={1}
              height={1}
              fill={rect.fill}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
