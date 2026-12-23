import {
  type EnvironmentId,
  type FileTraceAction,
  type LspDefinitionLocation,
  type ScopedThreadRef,
  WS_METHODS,
} from "@t3tools/contracts";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { T, Var } from "gt-react";
import {
  type MouseEvent,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { connectionAtomRuntime } from "~/connection/runtime";
import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import { useAtomCommand } from "~/state/use-atom-command";

import { FileLinkOpenerContext } from "./fileLinkOpener";

const lspDefinitionCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:lsp:definition",
  tag: WS_METHODS.lspDefinition,
});

const traceRecordCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:trace:record",
  tag: WS_METHODS.traceRecord,
});

const SUPPORTED_LSP_EXTENSION_PATTERN = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|pyi)$/i;
const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const QUOTED_MODULE_PATTERN = /^["'][^"']+["']$/;

const NON_CLICKABLE_KEYWORDS = new Set([
  "abstract",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "declare",
  "def",
  "default",
  "del",
  "delete",
  "do",
  "elif",
  "else",
  "enum",
  "except",
  "export",
  "extends",
  "false",
  "False",
  "finally",
  "for",
  "from",
  "function",
  "global",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "is",
  "keyof",
  "lambda",
  "let",
  "namespace",
  "new",
  "None",
  "nonlocal",
  "not",
  "null",
  "of",
  "or",
  "override",
  "pass",
  "private",
  "protected",
  "public",
  "raise",
  "readonly",
  "return",
  "satisfies",
  "self",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "True",
  "try",
  "type",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

interface NavigationHistoryEntry {
  readonly filePath: string;
  readonly line: number;
}

interface ThreadNavigationHistory {
  readonly back: NavigationHistoryEntry[];
  readonly forward: NavigationHistoryEntry[];
}

const MAX_HISTORY_ENTRIES = 50;
const navigationHistoryByThread = new Map<string, ThreadNavigationHistory>();
const historyListeners = new Set<() => void>();

function notifyHistoryListeners() {
  for (const listener of historyListeners) {
    listener();
  }
}

function subscribeHistory(listener: () => void): () => void {
  historyListeners.add(listener);
  return () => {
    historyListeners.delete(listener);
  };
}

function threadHistoryKey(threadRef: ScopedThreadRef): string {
  return `${threadRef.environmentId}:${threadRef.threadId}`;
}

function readHistoryCounts(threadRef: ScopedThreadRef): string {
  const history = navigationHistoryByThread.get(threadHistoryKey(threadRef));
  return `${history?.back.length ?? 0}:${history?.forward.length ?? 0}`;
}

function pushBackEntry(threadRef: ScopedThreadRef, entry: NavigationHistoryEntry) {
  const key = threadHistoryKey(threadRef);
  const current = navigationHistoryByThread.get(key) ?? { back: [], forward: [] };
  const last = current.back.at(-1);
  if (last && last.filePath === entry.filePath && last.line === entry.line) {
    navigationHistoryByThread.set(key, { back: current.back, forward: [] });
    notifyHistoryListeners();
    return;
  }
  navigationHistoryByThread.set(key, {
    back: [...current.back, entry].slice(-MAX_HISTORY_ENTRIES),
    forward: [],
  });
  notifyHistoryListeners();
}

function stepBackHistory(
  threadRef: ScopedThreadRef,
  currentEntry: NavigationHistoryEntry | null,
): NavigationHistoryEntry | undefined {
  const key = threadHistoryKey(threadRef);
  const current = navigationHistoryByThread.get(key);
  if (!current || current.back.length === 0) return undefined;
  const nextBack = [...current.back];
  const target = nextBack.pop()!;
  const nextForward = currentEntry
    ? [...current.forward, currentEntry].slice(-MAX_HISTORY_ENTRIES)
    : current.forward;
  navigationHistoryByThread.set(key, { back: nextBack, forward: nextForward });
  notifyHistoryListeners();
  return target;
}

function stepForwardHistory(
  threadRef: ScopedThreadRef,
  currentEntry: NavigationHistoryEntry | null,
): NavigationHistoryEntry | undefined {
  const key = threadHistoryKey(threadRef);
  const current = navigationHistoryByThread.get(key);
  if (!current || current.forward.length === 0) return undefined;
  const nextForward = [...current.forward];
  const target = nextForward.pop()!;
  const nextBack = currentEntry
    ? [...current.back, currentEntry].slice(-MAX_HISTORY_ENTRIES)
    : current.back;
  navigationHistoryByThread.set(key, { back: nextBack, forward: nextForward });
  notifyHistoryListeners();
  return target;
}

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
}

function isSupportedLspFile(relativePath: string | null): boolean {
  return relativePath !== null && SUPPORTED_LSP_EXTENSION_PATTERN.test(relativePath);
}

function findClickableTokenFromEvent(event: MouseEvent<HTMLElement>): HTMLElement | null {
  const path = event.nativeEvent.composedPath();
  let row: HTMLElement | null = null;
  let deepestSpan: HTMLElement | null = null;

  for (const node of path) {
    if (!isElementOfAnyWindow(node)) continue;
    if (node.matches("[data-column-number]")) {
      return null;
    }
    if (!row && node.matches("[data-line]")) {
      row = node as HTMLElement;
      break;
    }
    if (!deepestSpan && node.tagName === "SPAN") {
      deepestSpan = node as HTMLElement;
    }
  }

  if (!row || !deepestSpan || !row.contains(deepestSpan)) return null;
  const text = (deepestSpan.textContent ?? "").trim();
  if (!text) return null;

  if (IDENTIFIER_PATTERN.test(text) && !NON_CLICKABLE_KEYWORDS.has(text)) {
    return deepestSpan;
  }

  if (QUOTED_MODULE_PATTERN.test(text)) {
    const lineText = row.textContent ?? "";
    if (/\b(?:import|from|export|require)\b/.test(lineText)) {
      return deepestSpan;
    }
  }

  return null;
}

interface CaretPositionLike {
  readonly offsetNode: Node | null;
  readonly offset: number;
}

type DocumentWithCaretPosition = Document & {
  caretPositionFromPoint?: (
    x: number,
    y: number,
    options?: { readonly shadowRoots?: ReadonlyArray<ShadowRoot> },
  ) => CaretPositionLike | null;
};

function resolveLineAndColumnFromClick(
  event: MouseEvent<HTMLElement>,
): { readonly line: number; readonly column: number } | null {
  const path = event.nativeEvent.composedPath();
  let row: HTMLElement | null = null;
  let shadowRoot: ShadowRoot | null = null;
  let deepestElementInRow: HTMLElement | null = null;

  for (const node of path) {
    if (isElementOfAnyWindow(node)) {
      if (node.matches("[data-column-number]")) {
        return null;
      }
      if (!row && node.matches("[data-line]")) {
        row = node as HTMLElement;
      } else if (!row && !deepestElementInRow) {
        deepestElementInRow = node as HTMLElement;
      }
    } else if (node instanceof ShadowRoot && !shadowRoot) {
      shadowRoot = node;
    }
  }

  if (!row) return null;
  const line = Number(row.dataset.line);
  if (!Number.isInteger(line) || line < 1) return null;

  const doc = row.ownerDocument as DocumentWithCaretPosition;

  // Primary path: pierce shadow DOM with caretPositionFromPoint for exact character column.
  if (typeof doc.caretPositionFromPoint === "function") {
    try {
      const caret = shadowRoot
        ? doc.caretPositionFromPoint(event.clientX, event.clientY, { shadowRoots: [shadowRoot] })
        : doc.caretPositionFromPoint(event.clientX, event.clientY);
      if (caret?.offsetNode && row.contains(caret.offsetNode)) {
        const range = doc.createRange();
        range.setStart(row, 0);
        range.setEnd(caret.offsetNode, caret.offset);
        return { line, column: range.toString().length + 1 };
      }
    } catch {
      // Fall through to token-span fallback.
    }
  }

  // Fallback: measure offset to the clicked syntax token span inside the row.
  if (deepestElementInRow && row.contains(deepestElementInRow)) {
    const range = doc.createRange();
    range.setStart(row, 0);
    range.setEnd(deepestElementInRow, 0);
    const tokenStart = range.toString().length;
    const tokenText = deepestElementInRow.textContent ?? "";
    const rect = deepestElementInRow.getBoundingClientRect();
    let offsetWithinToken = 0;
    if (rect.width > 0 && tokenText.length > 1) {
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      offsetWithinToken = Math.min(tokenText.length - 1, Math.floor(ratio * tokenText.length));
    }
    return { line, column: tokenStart + offsetWithinToken + 1 };
  }

  return null;
}

export interface DefinitionPickerState {
  readonly x: number;
  readonly y: number;
  readonly kind: "definition" | "references";
  readonly contextKey: string;
  readonly originLine: number;
  readonly symbol: string | undefined;
  readonly locations: ReadonlyArray<LspDefinitionLocation>;
}

function applyHighlightedToken(
  activeRef: { current: HTMLElement | null },
  next: HTMLElement | null,
) {
  const previous = activeRef.current;
  if (previous === next) return;
  if (previous) {
    previous.removeAttribute("data-lsp-link-token");
  }
  if (next && next.isConnected) {
    next.setAttribute("data-lsp-link-token", "true");
    activeRef.current = next;
  } else {
    activeRef.current = null;
  }
}

export function useGoToDefinition(options: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly relativePath: string | null;
  readonly currentLine?: number | null;
  readonly enabled: boolean;
}) {
  const { environmentId, threadRef, cwd, relativePath, currentLine, enabled } = options;
  const isActive = enabled && isSupportedLspFile(relativePath);
  const openFileLink = useContext(FileLinkOpenerContext);
  const requestDefinition = useAtomCommand(lspDefinitionCommand, {
    label: "go to definition",
    reportFailure: false,
  });
  const recordTraceCommand = useAtomCommand(traceRecordCommand, {
    label: "record file trace",
    reportFailure: false,
  });

  const emitTrace = useEffectEvent(
    (entry: {
      readonly action: FileTraceAction;
      readonly fromFile?: string;
      readonly fromLine?: number;
      readonly symbol?: string;
      readonly toFile: string;
      readonly toLine?: number;
      readonly preview?: string;
    }) => {
      if (!cwd || !entry.toFile) return;
      void recordTraceCommand({
        environmentId,
        input: {
          threadId: threadRef.threadId,
          cwd,
          action: entry.action,
          ...(entry.fromFile ? { fromFile: entry.fromFile } : {}),
          ...(entry.fromLine !== undefined ? { fromLine: entry.fromLine } : {}),
          ...(entry.symbol ? { symbol: entry.symbol.slice(0, 200) } : {}),
          toFile: entry.toFile,
          ...(entry.toLine !== undefined ? { toLine: entry.toLine } : {}),
          ...(entry.preview ? { preview: entry.preview.slice(0, 240) } : {}),
        },
      }).catch(() => {
        // Trace recording is best-effort and never blocks navigation.
      });
    },
  );

  const lastOpenedFileKeyRef = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records file open events to the local per-thread trace store
  useEffect(() => {
    if (!enabled || !relativePath || !cwd) return;
    const openKey = `${threadRef.threadId}:${relativePath}:${currentLine ?? ""}`;
    if (lastOpenedFileKeyRef.current === openKey) return;
    lastOpenedFileKeyRef.current = openKey;
    emitTrace({
      action: "open-file",
      toFile: relativePath,
      ...(currentLine !== null && currentLine !== undefined ? { toLine: currentLine } : {}),
    });
  }, [currentLine, cwd, enabled, relativePath, threadRef.threadId]);

  const [isResolving, setIsResolving] = useState(false);
  const [pickerState, setPickerState] = useState<DefinitionPickerState | null>(null);
  const requestIdRef = useRef(0);
  const lastHoveredTokenRef = useRef<HTMLElement | null>(null);
  const activeHighlightedTokenRef = useRef<HTMLElement | null>(null);

  const contextKey = `${threadRef.environmentId}:${threadRef.threadId}:${relativePath ?? ""}`;
  const historyCounts = useSyncExternalStore(
    subscribeHistory,
    () => readHistoryCounts(threadRef),
    () => "0:0",
  );
  const [backCountText = "0", forwardCountText = "0"] = historyCounts.split(":");
  const canGoBack = Number(backCountText) > 0;
  const canGoForward = Number(forwardCountText) > 0;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keyboard/blur listeners to toggle shadow DOM hover underline
  useEffect(() => {
    if (!isActive) {
      applyHighlightedToken(activeHighlightedTokenRef, null);
      return;
    }
    const useMeta = isMacPlatform();
    const onKeyDown = (event: KeyboardEvent) => {
      if (useMeta ? event.key === "Meta" : event.key === "Control") {
        applyHighlightedToken(activeHighlightedTokenRef, lastHoveredTokenRef.current);
      }
      if (event.key === "Escape") {
        setPickerState(null);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (useMeta ? event.key === "Meta" : event.key === "Control") {
        applyHighlightedToken(activeHighlightedTokenRef, null);
      }
    };
    const onBlur = () => applyHighlightedToken(activeHighlightedTokenRef, null);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      applyHighlightedToken(activeHighlightedTokenRef, null);
    };
  }, [isActive]);

  const navigateToLocation = (
    location: LspDefinitionLocation,
    originLine: number,
    action: "go-to-definition" | "go-to-references" = "go-to-definition",
    symbol?: string,
  ) => {
    applyHighlightedToken(activeHighlightedTokenRef, null);
    if (relativePath !== null) {
      pushBackEntry(threadRef, {
        filePath: relativePath,
        line: originLine,
      });
    }
    emitTrace({
      action,
      ...(relativePath !== null ? { fromFile: relativePath, fromLine: originLine } : {}),
      ...(symbol ? { symbol } : {}),
      toFile: location.filePath,
      toLine: location.line,
      ...(location.preview ? { preview: location.preview } : {}),
    });
    setPickerState(null);
    openFileLink(threadRef, location.filePath, location.line);
  };

  const goBack = () => {
    const currentEntry =
      relativePath !== null ? { filePath: relativePath, line: currentLine ?? 1 } : null;
    const previous = stepBackHistory(threadRef, currentEntry);
    if (!previous) return;
    emitTrace({
      action: "back",
      ...(currentEntry ? { fromFile: currentEntry.filePath, fromLine: currentEntry.line } : {}),
      toFile: previous.filePath,
      toLine: previous.line,
    });
    setPickerState(null);
    openFileLink(threadRef, previous.filePath, previous.line);
  };

  const goForward = () => {
    const currentEntry =
      relativePath !== null ? { filePath: relativePath, line: currentLine ?? 1 } : null;
    const next = stepForwardHistory(threadRef, currentEntry);
    if (!next) return;
    emitTrace({
      action: "forward",
      ...(currentEntry ? { fromFile: currentEntry.filePath, fromLine: currentEntry.line } : {}),
      toFile: next.filePath,
      toLine: next.line,
    });
    setPickerState(null);
    openFileLink(threadRef, next.filePath, next.line);
  };

  // Prevent @pierre/diffs Editor from adding multi-cursor blinking carets on Cmd/Ctrl+mousedown.
  const handlePointerOrMouseDownCapture = (event: MouseEvent<HTMLElement>) => {
    if (!isActive || relativePath === null) return;
    const isModifierClick = isMacPlatform()
      ? event.metaKey && !event.ctrlKey && !event.altKey
      : event.ctrlKey && !event.metaKey && !event.altKey;
    if (!isModifierClick || event.button !== 0) return;
    if (!resolveLineAndColumnFromClick(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const handleMouseMoveCapture = (event: MouseEvent<HTMLElement>) => {
    if (!isActive) return;
    const token = findClickableTokenFromEvent(event);
    lastHoveredTokenRef.current = token;
    const isModifierHeld = isMacPlatform()
      ? event.metaKey && !event.ctrlKey && !event.altKey
      : event.ctrlKey && !event.metaKey && !event.altKey;
    applyHighlightedToken(activeHighlightedTokenRef, isModifierHeld ? token : null);
  };

  const handleMouseLeave = () => {
    lastHoveredTokenRef.current = null;
    applyHighlightedToken(activeHighlightedTokenRef, null);
  };

  const handleClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!isActive || relativePath === null) return;
    const isModifierClick = isMacPlatform()
      ? event.metaKey && !event.ctrlKey && !event.altKey
      : event.ctrlKey && !event.metaKey && !event.altKey;
    if (!isModifierClick || event.button !== 0) return;

    const position = resolveLineAndColumnFromClick(event);
    if (!position) return;
    const clickedToken = findClickableTokenFromEvent(event);
    const clickedSymbol = clickedToken?.textContent?.trim() || undefined;

    event.preventDefault();
    event.stopPropagation();

    const clickX = event.clientX;
    const clickY = event.clientY;
    const currentRequestId = ++requestIdRef.current;
    setIsResolving(true);
    setPickerState(null);

    void requestDefinition({
      environmentId,
      input: {
        cwd,
        relativePath,
        line: position.line,
        column: position.column,
      },
    })
      .then((result) => {
        if (requestIdRef.current !== currentRequestId) return;
        setIsResolving(false);
        if (result._tag !== "Success") return;
        const locations = result.value.locations;
        const kind = result.value.kind ?? "definition";
        if (locations.length === 0) return;
        if (kind === "definition" && locations.length === 1) {
          navigateToLocation(locations[0]!, position.line, "go-to-definition", clickedSymbol);
          return;
        }
        setPickerState({
          x: clickX,
          y: clickY,
          kind,
          contextKey,
          originLine: position.line,
          symbol: clickedSymbol,
          locations,
        });
      })
      .catch(() => {
        if (requestIdRef.current === currentRequestId) {
          setIsResolving(false);
        }
      });
  };

  const visiblePicker =
    pickerState !== null && pickerState.contextKey === contextKey ? pickerState : null;

  return {
    isResolving,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    picker: visiblePicker,
    dismissPicker: () => setPickerState(null),
    selectPickerLocation: (location: LspDefinitionLocation) => {
      navigateToLocation(
        location,
        visiblePicker?.originLine ?? 1,
        visiblePicker?.kind === "references" ? "go-to-references" : "go-to-definition",
        visiblePicker?.symbol,
      );
    },
    handlePointerOrMouseDownCapture,
    handleMouseMoveCapture,
    handleMouseLeave,
    handleClickCapture,
  };
}

export function DefinitionPickerPopover(props: {
  readonly picker: DefinitionPickerState;
  readonly onSelect: (location: LspDefinitionLocation) => void;
  readonly onDismiss: () => void;
}) {
  const { picker, onSelect, onDismiss } = props;
  const clampedLeft =
    typeof window !== "undefined"
      ? Math.min(picker.x, Math.max(12, window.innerWidth - 420))
      : picker.x;
  const clampedTop =
    typeof window !== "undefined"
      ? Math.min(picker.y + 8, Math.max(12, window.innerHeight - 260))
      : picker.y + 8;

  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
    >
      <div
        role="menu"
        style={{ left: clampedLeft, top: clampedTop }}
        className="fixed max-h-60 w-96 overflow-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg"
      >
        <div className="px-2 py-1 text-2xs font-medium text-muted-foreground">
          {picker.kind === "references" ? (
            <T>
              References (<Var>{picker.locations.length}</Var>)
            </T>
          ) : (
            <T>
              Go to Definition (<Var>{picker.locations.length}</Var>)
            </T>
          )}
        </div>
        {picker.locations.map((location) => (
          <button
            key={`${location.filePath}:${location.line}:${location.column}`}
            type="button"
            className="flex w-full cursor-pointer flex-col gap-0.5 rounded px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground"
            onClick={() => onSelect(location)}
          >
            <span className="truncate font-mono text-2xs font-medium">
              {location.filePath}:{location.line}
            </span>
            {location.preview ? (
              <span className="truncate font-mono text-2xs text-muted-foreground">
                {location.preview}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
