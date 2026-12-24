import { type MouseEvent, useEffect, useEffectEvent, useRef, useState } from "react";

import { isElementOfAnyWindow } from "~/lib/ownerWindow";

import { computeFoldRegions, type FoldRegion } from "./codeFolding";

const FOLD_STATE_ATTRIBUTE = "data-fold-state";
const FOLD_HIDDEN_ATTRIBUTE = "data-fold-hidden";
const FOLD_SUMMARY_ATTRIBUTE = "data-fold-summary";

interface FoldRenderSnapshot {
  readonly regionsByStartLine: ReadonlyMap<number, FoldRegion>;
  readonly foldedStartLines: ReadonlySet<number>;
  readonly hiddenLines: ReadonlySet<number>;
}

function buildRenderSnapshot(
  regions: ReadonlyArray<FoldRegion>,
  foldedStartLines: ReadonlySet<number>,
): FoldRenderSnapshot {
  const regionsByStartLine = new Map<number, FoldRegion>();
  const hiddenLines = new Set<number>();

  for (const region of regions) {
    regionsByStartLine.set(region.startLine, region);
    if (foldedStartLines.has(region.startLine)) {
      for (let line = region.startLine + 1; line <= region.endLine; line += 1) {
        hiddenLines.add(line);
      }
    }
  }

  return { regionsByStartLine, foldedStartLines, hiddenLines };
}

function applyFoldsToShadowRoot(root: ShadowRoot | HTMLElement, snapshot: FoldRenderSnapshot) {
  for (const gutter of root.querySelectorAll<HTMLElement>("[data-column-number]")) {
    const lineNumber = Number(gutter.dataset.columnNumber);
    const isHidden = snapshot.hiddenLines.has(lineNumber);
    if (isHidden) {
      if (gutter.getAttribute(FOLD_HIDDEN_ATTRIBUTE) !== "true") {
        gutter.setAttribute(FOLD_HIDDEN_ATTRIBUTE, "true");
      }
    } else if (gutter.hasAttribute(FOLD_HIDDEN_ATTRIBUTE)) {
      gutter.removeAttribute(FOLD_HIDDEN_ATTRIBUTE);
    }

    const region = snapshot.regionsByStartLine.get(lineNumber);
    if (region && !isHidden) {
      const state = snapshot.foldedStartLines.has(lineNumber) ? "collapsed" : "expanded";
      if (gutter.getAttribute(FOLD_STATE_ATTRIBUTE) !== state) {
        gutter.setAttribute(FOLD_STATE_ATTRIBUTE, state);
      }
    } else if (gutter.hasAttribute(FOLD_STATE_ATTRIBUTE)) {
      gutter.removeAttribute(FOLD_STATE_ATTRIBUTE);
    }
  }

  for (const row of root.querySelectorAll<HTMLElement>("[data-line]")) {
    const lineNumber = Number(row.dataset.line);
    const isHidden = snapshot.hiddenLines.has(lineNumber);
    if (isHidden) {
      if (row.getAttribute(FOLD_HIDDEN_ATTRIBUTE) !== "true") {
        row.setAttribute(FOLD_HIDDEN_ATTRIBUTE, "true");
      }
    } else if (row.hasAttribute(FOLD_HIDDEN_ATTRIBUTE)) {
      row.removeAttribute(FOLD_HIDDEN_ATTRIBUTE);
    }

    const region = snapshot.regionsByStartLine.get(lineNumber);
    if (region && !isHidden && snapshot.foldedStartLines.has(lineNumber)) {
      const hiddenCount = region.endLine - region.startLine;
      const summary = `⋯ ${hiddenCount} ${hiddenCount === 1 ? "line" : "lines"}`;
      if (row.getAttribute(FOLD_SUMMARY_ATTRIBUTE) !== summary) {
        row.setAttribute(FOLD_SUMMARY_ATTRIBUTE, summary);
      }
    } else if (row.hasAttribute(FOLD_SUMMARY_ATTRIBUTE)) {
      row.removeAttribute(FOLD_SUMMARY_ATTRIBUTE);
    }
  }
}

interface ObservedFoldContainer {
  readonly observer: MutationObserver;
  frameId: number | null;
}

export function useCodeFolding(options: {
  readonly fileKey: string;
  readonly contents: string;
  readonly enabled: boolean;
}) {
  const { fileKey, contents, enabled } = options;

  const regions = enabled ? computeFoldRegions(contents) : [];

  const [foldState, setFoldState] = useState<{
    readonly fileKey: string;
    readonly startLines: ReadonlySet<number>;
  }>(() => ({ fileKey, startLines: new Set() }));

  const activeFoldedLines =
    foldState.fileKey === fileKey ? foldState.startLines : new Set<number>();

  const snapshot = buildRenderSnapshot(regions, activeFoldedLines);
  const snapshotRef = useRef(snapshot);

  const activeLineRef = useRef<number | null>(null);
  const observedRef = useRef<Map<HTMLElement, ObservedFoldContainer>>(new Map());

  const repaintAllContainers = useEffectEvent((nextSnapshot: FoldRenderSnapshot) => {
    snapshotRef.current = nextSnapshot;
    for (const [container, entry] of observedRef.current.entries()) {
      if (!container.isConnected) {
        entry.observer.disconnect();
        if (entry.frameId !== null) cancelAnimationFrame(entry.frameId);
        observedRef.current.delete(container);
        continue;
      }
      applyFoldsToShadowRoot(container.shadowRoot ?? container, nextSnapshot);
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- disconnects shadow DOM observers on unmount
  useEffect(() => {
    const observed = observedRef.current;
    return () => {
      for (const entry of observed.values()) {
        entry.observer.disconnect();
        if (entry.frameId !== null) cancelAnimationFrame(entry.frameId);
      }
      observed.clear();
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- repaints shadow DOM fold attributes when folded regions change
  useEffect(() => {
    repaintAllContainers(snapshot);
  }, [snapshot]);

  const updateFoldedLines = (updater: (current: ReadonlySet<number>) => Set<number>) => {
    setFoldState((previous) => {
      const base = previous.fileKey === fileKey ? previous.startLines : new Set<number>();
      return { fileKey, startLines: updater(base) };
    });
  };

  const toggleFoldAtLine = (line: number) => {
    if (!snapshotRef.current.regionsByStartLine.has(line)) return;
    updateFoldedLines((current) => {
      const next = new Set(current);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  };

  const foldLevel = (level: number) => {
    const targets = regions.filter((region) => region.level === level);
    if (targets.length === 0) return;
    updateFoldedLines(() => new Set(targets.map((region) => region.startLine)));
  };

  const unfoldAll = () => {
    updateFoldedLines(() => new Set());
  };

  const foldEnclosingAtLine = (line: number | null) => {
    if (line === null) return;
    let best: FoldRegion | null = null;
    for (const region of regions) {
      if (region.startLine <= line && region.endLine >= line) {
        if (!best || region.startLine > best.startLine) {
          best = region;
        }
      }
    }
    if (!best) return;
    updateFoldedLines((current) => {
      const next = new Set(current);
      next.add(best.startLine);
      return next;
    });
  };

  const unfoldEnclosingAtLine = (line: number | null) => {
    if (line === null) return;
    updateFoldedLines((current) => {
      const next = new Set(current);
      for (const region of regions) {
        if (region.startLine <= line && region.endLine >= line && next.has(region.startLine)) {
          next.delete(region.startLine);
        }
      }
      return next;
    });
  };

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!enabled || event.isComposing || event.defaultPrevented) return;
    if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    // Do not hijack Ctrl shortcuts inside terminals or text inputs outside the file viewer.
    const target = event.target;
    if (
      isElementOfAnyWindow(target) &&
      (target.closest("[data-terminal-surface], .xterm") !== null ||
        target.matches("input, textarea"))
    ) {
      return;
    }

    if (event.key === "1") {
      event.preventDefault();
      event.stopPropagation();
      foldLevel(1);
    } else if (event.key === "2") {
      event.preventDefault();
      event.stopPropagation();
      foldLevel(2);
    } else if (event.key === "0") {
      event.preventDefault();
      event.stopPropagation();
      unfoldAll();
    } else if (event.key === "[") {
      event.preventDefault();
      event.stopPropagation();
      foldEnclosingAtLine(activeLineRef.current);
    } else if (event.key === "]") {
      event.preventDefault();
      event.stopPropagation();
      unfoldEnclosingAtLine(activeLineRef.current);
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for Ctrl+1/2/0/[/] fold shortcuts while a code file is open
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("keydown", handleShortcut, true);
    return () => {
      window.removeEventListener("keydown", handleShortcut, true);
    };
  }, [enabled]);

  const handlePointerDownCapture = (event: MouseEvent<HTMLElement>) => {
    if (!enabled || event.button !== 0 || event.metaKey || event.ctrlKey) return;
    const path = event.nativeEvent.composedPath();
    for (const node of path) {
      if (!isElementOfAnyWindow(node)) continue;
      if (node.matches("[data-column-number]")) {
        const line = Number((node as HTMLElement).dataset.columnNumber);
        if (Number.isInteger(line) && line >= 1) {
          activeLineRef.current = line;
          if (node.hasAttribute(FOLD_STATE_ATTRIBUTE)) {
            // Clicking the left side (chevron zone) or clicking a collapsed gutter toggles fold.
            const rect = node.getBoundingClientRect();
            const isCollapsed = node.getAttribute(FOLD_STATE_ATTRIBUTE) === "collapsed";
            if (isCollapsed || event.clientX - rect.left <= 18) {
              event.preventDefault();
              event.stopPropagation();
              toggleFoldAtLine(line);
            }
          }
        }
        return;
      }
      if (node.matches("[data-line]")) {
        const line = Number((node as HTMLElement).dataset.line);
        if (Number.isInteger(line) && line >= 1) {
          activeLineRef.current = line;
          // Clicking anywhere on a collapsed header line expands it if clicked past its text (the badge).
          if (node.hasAttribute(FOLD_SUMMARY_ATTRIBUTE) && event.detail === 2) {
            event.preventDefault();
            event.stopPropagation();
            toggleFoldAtLine(line);
          }
        }
        return;
      }
    }
  };

  const applyToContainer = (fileContainer: HTMLElement, phase: string) => {
    if (phase === "unmount") {
      const existing = observedRef.current.get(fileContainer);
      if (existing) {
        existing.observer.disconnect();
        if (existing.frameId !== null) cancelAnimationFrame(existing.frameId);
        observedRef.current.delete(fileContainer);
      }
      return;
    }

    const root = fileContainer.shadowRoot ?? fileContainer;
    if (!observedRef.current.has(fileContainer)) {
      const entry: ObservedFoldContainer = {
        frameId: null,
        observer: new MutationObserver(() => {
          if (entry.frameId !== null) return;
          entry.frameId = requestAnimationFrame(() => {
            entry.frameId = null;
            if (fileContainer.isConnected) {
              applyFoldsToShadowRoot(
                fileContainer.shadowRoot ?? fileContainer,
                snapshotRef.current,
              );
            }
          });
        }),
      };
      entry.observer.observe(root, { childList: true, subtree: true });
      observedRef.current.set(fileContainer, entry);
    }

    applyFoldsToShadowRoot(root, snapshotRef.current);
  };

  return {
    hasFoldableRegions: regions.length > 0,
    foldedCount: activeFoldedLines.size,
    foldTopLevel: () => foldLevel(1),
    unfoldAll,
    applyToContainer,
    handlePointerDownCapture,
  };
}
