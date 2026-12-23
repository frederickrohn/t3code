import { type EnvironmentId, type GitGutterLineMark, WS_METHODS } from "@t3tools/contracts";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { useEffect, useEffectEvent, useRef } from "react";

import { connectionAtomRuntime } from "~/connection/runtime";
import { useAtomCommand } from "~/state/use-atom-command";

const GIT_GUTTER_ATTRIBUTE = "data-git-gutter";
const GIT_GUTTER_SCOPE_ATTRIBUTE = "data-git-gutter-scope";

const gitFileGutterDiffCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:git:file-gutter-diff",
  tag: WS_METHODS.gitFileGutterDiff,
});

function applyMarksToShadowRoot(
  root: ShadowRoot | HTMLElement,
  marksByLine: ReadonlyMap<number, GitGutterLineMark>,
) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-column-number]")) {
    const lineNumber = Number(element.dataset.columnNumber);
    const mark = marksByLine.get(lineNumber);
    if (mark) {
      if (element.getAttribute(GIT_GUTTER_ATTRIBUTE) !== mark.kind) {
        element.setAttribute(GIT_GUTTER_ATTRIBUTE, mark.kind);
      }
      const scope = mark.scope ?? "uncommitted";
      if (element.getAttribute(GIT_GUTTER_SCOPE_ATTRIBUTE) !== scope) {
        element.setAttribute(GIT_GUTTER_SCOPE_ATTRIBUTE, scope);
      }
    } else {
      if (element.hasAttribute(GIT_GUTTER_ATTRIBUTE)) {
        element.removeAttribute(GIT_GUTTER_ATTRIBUTE);
      }
      if (element.hasAttribute(GIT_GUTTER_SCOPE_ATTRIBUTE)) {
        element.removeAttribute(GIT_GUTTER_SCOPE_ATTRIBUTE);
      }
    }
  }
}

interface ObservedContainer {
  readonly observer: MutationObserver;
  frameId: number | null;
}

export function useGitGutterDiff(options: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string | null;
  readonly workspaceMutationId: string | null;
  readonly contents: string;
  readonly pendingSave: boolean;
  readonly enabled: boolean;
}) {
  const { environmentId, cwd, relativePath, workspaceMutationId, contents, pendingSave, enabled } =
    options;
  const requestGutterDiff = useAtomCommand(gitFileGutterDiffCommand, {
    label: "git file gutter diff",
    reportFailure: false,
  });
  const marksRef = useRef<Map<number, GitGutterLineMark>>(new Map());
  const observedRef = useRef<Map<HTMLElement, ObservedContainer>>(new Map());

  const runRequest = useEffectEvent(
    (targetEnvironmentId: EnvironmentId, targetCwd: string, targetRelativePath: string) =>
      requestGutterDiff({
        environmentId: targetEnvironmentId,
        input: { cwd: targetCwd, relativePath: targetRelativePath },
      }),
  );

  const repaintAllContainers = useEffectEvent(() => {
    for (const [container, entry] of observedRef.current.entries()) {
      if (!container.isConnected) {
        entry.observer.disconnect();
        if (entry.frameId !== null) cancelAnimationFrame(entry.frameId);
        observedRef.current.delete(container);
        continue;
      }
      applyMarksToShadowRoot(container.shadowRoot ?? container, marksRef.current);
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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches git gutter marks from server RPC whenever file, git state, or saved contents change
  useEffect(() => {
    let cancelled = false;
    // Reference workspaceMutationId, contents, and pendingSave so saves and edits re-query git diff.
    const shouldSkip =
      !enabled ||
      !cwd ||
      !relativePath ||
      (pendingSave && contents.length >= 0 && workspaceMutationId !== undefined);
    if (!enabled || !cwd || !relativePath) {
      marksRef.current = new Map();
      repaintAllContainers();
      return;
    }
    if (shouldSkip) {
      // Wait for in-flight auto-save to flush to disk before running git diff.
      return;
    }

    const timer = setTimeout(() => {
      void runRequest(environmentId, cwd, relativePath)
        .then((result) => {
          if (cancelled) return;
          const nextMarks = new Map<number, GitGutterLineMark>();
          if (result._tag === "Success") {
            for (const mark of result.value.marks) {
              nextMarks.set(mark.line, mark);
            }
          }
          marksRef.current = nextMarks;
          repaintAllContainers();
        })
        .catch(() => {
          // Ignore transient RPC failures; next mutation or reopen will retry.
        });
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [contents, cwd, enabled, environmentId, pendingSave, relativePath, workspaceMutationId]);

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
      const entry: ObservedContainer = {
        frameId: null,
        observer: new MutationObserver(() => {
          if (entry.frameId !== null) return;
          entry.frameId = requestAnimationFrame(() => {
            entry.frameId = null;
            if (fileContainer.isConnected) {
              applyMarksToShadowRoot(fileContainer.shadowRoot ?? fileContainer, marksRef.current);
            }
          });
        }),
      };
      entry.observer.observe(root, { childList: true, subtree: true });
      observedRef.current.set(fileContainer, entry);
    }

    applyMarksToShadowRoot(root, marksRef.current);
  };

  return { applyToContainer };
}
