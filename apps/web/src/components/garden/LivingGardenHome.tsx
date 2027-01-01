import { part, plural, useGT } from "gt-react";
import { useEffect, useSyncExternalStore } from "react";

import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useRenderedAppearance } from "../../hooks/useTheme";
import { useQuietThreadShells } from "../../state/entities";
import {
  GardenDewdropIcon,
  GardenSproutIcon,
  GardenWateringCanIcon,
  GardenWiltedLeafIcon,
} from "./GardenIcons";
import { WoodlandHollowScene } from "./WoodlandHollowScene";
import {
  deriveGardenView,
  getGardenStateSnapshot,
  pullGardenStoreWeed,
  subscribeGardenState,
  syncGardenStoreWithWork,
  type GardenStatusKind,
} from "./gardenBedState";

function StatusAccentIcon({ kind }: { readonly kind: GardenStatusKind }) {
  if (kind === "thirsty" || kind === "drying") {
    return <GardenWiltedLeafIcon aria-hidden="true" className="size-3.5 shrink-0" />;
  }
  if (kind === "starting") {
    return <GardenSproutIcon aria-hidden="true" className="size-3.5 shrink-0" />;
  }
  if (kind === "thriving") {
    return <GardenWateringCanIcon aria-hidden="true" className="size-3.5 shrink-0" />;
  }
  return <GardenDewdropIcon aria-hidden="true" className="size-3.5 shrink-0" />;
}

export function LivingGardenHome({
  variant = "draft-hero",
}: {
  readonly variant?: "draft-hero" | "no-projects";
}) {
  const gt = useGT();
  const appearance = useRenderedAppearance();
  const nowMinute = useNowMinute();
  const isWideWindow = useMediaQuery({ min: 860 });
  const threads = useQuietThreadShells();
  const state = useSyncExternalStore(
    subscribeGardenState,
    getGardenStateSnapshot,
    getGardenStateSnapshot,
  );

  let latestWorkMs: number | null = null;
  for (const thread of threads) {
    const raw = thread.latestUserAuthoredMessageAt ?? thread.latestUserMessageAt;
    if (!raw) continue;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && (latestWorkMs === null || parsed > latestWorkMs)) {
      latestWorkMs = parsed;
    }
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs newly observed user activity into the external localStorage garden store
  useEffect(() => {
    syncGardenStoreWithWork(latestWorkMs);
  }, [latestWorkMs]);

  const parsedNow = Date.parse(nowMinute);
  const view = deriveGardenView(state, Number.isFinite(parsedNow) ? parsedNow : 0);
  const isNight = appearance === "dark";
  const layout = isWideWindow ? "panoramic" : "large";

  const idleDays = view.idleDays;
  const plantCount = view.plantCount;

  const statusText =
    view.statusKind === "thirsty"
      ? view.weedCount > 0
        ? gt`Thirsty after ${plural({ idleDays }, { one: part`${{ idleDays }} day`, other: part`${{ idleDays }} days` })} · send a message to water or click weeds to pull`
        : gt`Soil is dry after ${plural({ idleDays }, { one: part`${{ idleDays }} day`, other: part`${{ idleDays }} days` })} · send a message to water the hollow`
      : view.statusKind === "drying"
        ? gt`Soil is drying out · send a message to keep the hollow tended`
        : view.statusKind === "starting"
          ? gt`Day 1 in the hollow · send a message to tend your first sprouts`
          : view.statusKind === "thriving"
            ? gt`Hollow thriving · ${plural({ plantCount }, { one: part`${{ plantCount }} woodland plant tended`, other: part`${{ plantCount }} woodland plants tended` })}`
            : gt`Tended today · ${plural({ plantCount }, { one: part`${{ plantCount }} plant growing`, other: part`${{ plantCount }} plants growing` })}`;

  const weedLabel = gt`Wild weed (click to pull)`;

  const containerClassName =
    variant === "no-projects"
      ? "pointer-events-auto mx-auto mb-5 flex w-full max-w-xl flex-col items-center gap-2.5"
      : "pointer-events-auto mx-auto mb-3.5 flex w-full max-w-full flex-col items-center gap-2 [@media(max-height:36rem)]:hidden";

  const frameClassName =
    layout === "panoramic"
      ? "w-full max-w-176 overflow-hidden rounded-lg"
      : "w-full max-w-120 overflow-hidden rounded-lg";

  return (
    <div className={containerClassName}>
      <div className={frameClassName}>
        <WoodlandHollowScene
          view={view}
          night={isNight}
          layout={layout}
          ariaLabel={statusText}
          weedLabel={weedLabel}
          onPullWeed={pullGardenStoreWeed}
        />
      </div>

      <p className="inline-flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <StatusAccentIcon kind={view.statusKind} />
        <span>{statusText}</span>
      </p>
    </div>
  );
}
