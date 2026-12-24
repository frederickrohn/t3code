import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { MessagesSquareIcon, XIcon } from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";

import type { SideChatParentPanel } from "../../lib/sideChatPane";
import type { ThreadSurface } from "../../rightPanelStore";
import { cn } from "~/lib/utils";
import SideThreadPane from "./SideThreadPane";

export interface DockedSideChatTab {
  readonly id: `thread:${string}`;
  readonly threadId: ThreadId;
  readonly label: string;
}

interface ThreadDockState {
  readonly tabs: ReadonlyArray<DockedSideChatTab>;
  readonly activeTabId: string | null;
  readonly heightPercent: number;
}

const EMPTY_DOCK_STATE: ThreadDockState = Object.freeze({
  tabs: [],
  activeTabId: null,
  heightPercent: 45,
});

const dockStateByParent = new Map<string, ThreadDockState>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribeDock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readDockState(parentRef: ScopedThreadRef): ThreadDockState {
  return dockStateByParent.get(scopedThreadKey(parentRef)) ?? EMPTY_DOCK_STATE;
}

export function hasDockedSideChats(parentRef: ScopedThreadRef): boolean {
  return readDockState(parentRef).tabs.length > 0;
}

export function openDockedSideChat(parentRef: ScopedThreadRef, threadId: ThreadId, label?: string) {
  const key = scopedThreadKey(parentRef);
  const current = dockStateByParent.get(key) ?? EMPTY_DOCK_STATE;
  const existing = current.tabs.find((tab) => tab.threadId === threadId);
  if (existing) {
    dockStateByParent.set(key, { ...current, activeTabId: existing.id });
    notifyListeners();
    return;
  }
  const tabId: `thread:${string}` = `thread:${threadId}`;
  const tabLabel =
    label && label.trim().length > 0 ? label.trim() : `Side chat ${current.tabs.length + 1}`;
  dockStateByParent.set(key, {
    ...current,
    tabs: [...current.tabs, { id: tabId, threadId, label: tabLabel }],
    activeTabId: tabId,
  });
  notifyListeners();
}

function activateDockedSideChat(parentRef: ScopedThreadRef, tabId: string) {
  const key = scopedThreadKey(parentRef);
  const current = dockStateByParent.get(key);
  if (!current || current.activeTabId === tabId) return;
  dockStateByParent.set(key, { ...current, activeTabId: tabId });
  notifyListeners();
}

function closeDockedSideChat(parentRef: ScopedThreadRef, tabId: string) {
  const key = scopedThreadKey(parentRef);
  const current = dockStateByParent.get(key);
  if (!current) return;
  const nextTabs = current.tabs.filter((tab) => tab.id !== tabId);
  if (nextTabs.length === 0) {
    dockStateByParent.delete(key);
  } else {
    const closedIndex = current.tabs.findIndex((tab) => tab.id === tabId);
    const nextActiveId =
      current.activeTabId === tabId
        ? (nextTabs[Math.min(closedIndex, nextTabs.length - 1)]?.id ?? nextTabs[0]!.id)
        : current.activeTabId;
    dockStateByParent.set(key, {
      ...current,
      tabs: nextTabs,
      activeTabId: nextActiveId,
    });
  }
  notifyListeners();
}

function setDockHeightPercent(parentRef: ScopedThreadRef, heightPercent: number) {
  const key = scopedThreadKey(parentRef);
  const current = dockStateByParent.get(key);
  if (!current) return;
  const clamped = Math.max(20, Math.min(75, Math.round(heightPercent)));
  if (clamped === current.heightPercent) return;
  dockStateByParent.set(key, { ...current, heightPercent: clamped });
  notifyListeners();
}

export function SideChatDockPanel(props: {
  readonly parentRef: ScopedThreadRef;
  readonly parentPanel: SideChatParentPanel;
  readonly containerRef: React.RefObject<HTMLDivElement | null>;
  readonly onOpenInMainView?: ((surface: ThreadSurface) => void) | undefined;
}) {
  const { parentRef, parentPanel, containerRef, onOpenInMainView } = props;
  const gt = useGT();
  const state = useSyncExternalStore(
    subscribeDock,
    () => readDockState(parentRef),
    () => EMPTY_DOCK_STATE,
  );
  const draggingRef = useRef(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const activeTab =
    state.tabs.length > 0
      ? (state.tabs.find((tab) => tab.id === state.activeTabId) ?? state.tabs[0]!)
      : null;
  const activeTabId = activeTab?.id ?? null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- focuses the newly opened/selected docked side chat composer once TipTap mounts
  useEffect(() => {
    if (!activeTabId) return;
    const dockElement = dockRef.current;
    if (!dockElement) return;

    const focusComposer = (): boolean => {
      const editable = dockElement.querySelector<HTMLElement>('[contenteditable="true"]');
      if (!editable) return false;
      editable.focus();
      return true;
    };

    let observer: MutationObserver | null = null;
    const frameId = requestAnimationFrame(() => {
      if (focusComposer()) return;
      observer = new MutationObserver(() => {
        if (focusComposer()) {
          observer?.disconnect();
          observer = null;
        }
      });
      observer.observe(dockElement, { childList: true, subtree: true });
    });

    const timeoutId = setTimeout(() => {
      observer?.disconnect();
      observer = null;
    }, 2500);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(timeoutId);
      observer?.disconnect();
    };
  }, [activeTabId]);

  if (!activeTab) return null;
  const activeSurface: ThreadSurface = {
    id: activeTab.id,
    kind: "thread",
    threadId: activeTab.threadId,
  };

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    event.preventDefault();
    draggingRef.current = true;
    const ownerWindow = container.ownerDocument.defaultView ?? window;

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!draggingRef.current) return;
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      const percent = ((rect.bottom - moveEvent.clientY) / rect.height) * 100;
      setDockHeightPercent(parentRef, percent);
    };
    const onPointerUp = () => {
      draggingRef.current = false;
      ownerWindow.removeEventListener("pointermove", onPointerMove);
      ownerWindow.removeEventListener("pointerup", onPointerUp);
    };
    ownerWindow.addEventListener("pointermove", onPointerMove);
    ownerWindow.addEventListener("pointerup", onPointerUp);
  };

  return (
    <div
      ref={dockRef}
      style={{ height: `${state.heightPercent}%` }}
      className="flex min-h-40 shrink-0 flex-col border-t border-border bg-background"
      data-side-chat-dock=""
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={gt`Resize side chat panel`}
        onPointerDown={handleResizePointerDown}
        className="h-1.5 w-full shrink-0 cursor-row-resize bg-transparent transition-colors hover:bg-primary/30"
      />
      <div className="flex h-8 shrink-0 items-center gap-1 overflow-x-auto border-b border-border/70 bg-muted/30 px-2">
        <MessagesSquareIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {state.tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={cn(
                  "group flex max-w-48 shrink-0 items-center gap-1 rounded px-2 py-0.5 text-xs transition-colors",
                  isActive
                    ? "bg-background font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <button
                  type="button"
                  className="cursor-pointer truncate text-left"
                  onClick={() => activateDockedSideChat(parentRef, tab.id)}
                >
                  {tab.label}
                </button>
                <button
                  type="button"
                  aria-label={gt`Close side chat tab`}
                  className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={(event) => {
                    event.stopPropagation();
                    closeDockedSideChat(parentRef, tab.id);
                  }}
                >
                  <XIcon className="size-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-2xs text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => closeDockedSideChat(parentRef, activeTab.id)}
          aria-label={gt`Close side chat`}
        >
          <T>Close</T>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SideThreadPane
          key={activeTab.id}
          parentRef={parentRef}
          surface={activeSurface}
          parentPanel={parentPanel}
          onClose={() => closeDockedSideChat(parentRef, activeTab.id)}
          onOpenInMainView={onOpenInMainView ? () => onOpenInMainView(activeSurface) : undefined}
        />
      </div>
    </div>
  );
}
