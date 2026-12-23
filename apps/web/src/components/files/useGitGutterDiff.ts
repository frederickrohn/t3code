import { type EnvironmentId, type GitGutterLineMark, WS_METHODS } from "@t3tools/contracts";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { useEffect, useEffectEvent, useRef } from "react";

import { connectionAtomRuntime } from "~/connection/runtime";
import { useAtomCommand } from "~/state/use-atom-command";

const GIT_GUTTER_ATTRIBUTE = "data-git-gutter";

const gitFileGutterDiffCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:git:file-gutter-diff",
  tag: WS_METHODS.gitFileGutterDiff,
});

function applyMarksToShadowRoot(
  root: ShadowRoot | HTMLElement,
  marksByLine: ReadonlyMap<number, GitGutterLineMark["kind"]>,
) {
  for (const element of root.querySelectorAll<HTMLElement>("[data-column-number]")) {
    const lineNumber = Number(element.dataset.columnNumber);
    const kind = marksByLine.get(lineNumber);
    if (kind) {
      if (element.getAttribute(GIT_GUTTER_ATTRIBUTE) !== kind) {
        element.setAttribute(GIT_GUTTER_ATTRIBUTE, kind);
      }
    } else if (element.hasAttribute(GIT_GUTTER_ATTRIBUTE)) {
      element.removeAttribute(GIT_GUTTER_ATTRIBUTE);
    }
  }
}

export function useGitGutterDiff(options: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string | null;
  readonly workspaceMutationId: string | null;
  readonly contentsRevision: string | number;
  readonly enabled: boolean;
}) {
  const { environmentId, cwd, relativePath, workspaceMutationId, contentsRevision, enabled } =
    options;
  const requestGutterDiff = useAtomCommand(gitFileGutterDiffCommand, {
    label: "git file gutter diff",
    reportFailure: false,
  });
  const marksRef = useRef<Map<number, GitGutterLineMark["kind"]>>(new Map());
  const containersRef = useRef<Set<HTMLElement>>(new Set());

  const runRequest = useEffectEvent(
    (targetEnvironmentId: EnvironmentId, targetCwd: string, targetRelativePath: string) =>
      requestGutterDiff({
        environmentId: targetEnvironmentId,
        input: { cwd: targetCwd, relativePath: targetRelativePath },
      }),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches git gutter marks from server RPC and stamps mounted shadow DOM gutter cells
  useEffect(() => {
    let cancelled = false;
    // Trigger a fresh git diff lookup whenever workspace files or file contents change.
    const refreshKey = `${workspaceMutationId ?? ""}:${contentsRevision}`;
    if (!enabled || !cwd || !relativePath || refreshKey.length === 0) {
      marksRef.current = new Map();
      for (const container of containersRef.current) {
        if (container.isConnected) {
          applyMarksToShadowRoot(container.shadowRoot ?? container, marksRef.current);
        }
      }
      return;
    }

    void runRequest(environmentId, cwd, relativePath)
      .then((result) => {
        if (cancelled) return;
        const nextMarks = new Map<number, GitGutterLineMark["kind"]>();
        if (result._tag === "Success") {
          for (const mark of result.value.marks) {
            nextMarks.set(mark.line, mark.kind);
          }
        }
        marksRef.current = nextMarks;
        for (const container of containersRef.current) {
          if (container.isConnected) {
            applyMarksToShadowRoot(container.shadowRoot ?? container, nextMarks);
          } else {
            containersRef.current.delete(container);
          }
        }
      })
      .catch(() => {
        // Ignore transient RPC failures; next mutation or reopen will retry.
      });

    return () => {
      cancelled = true;
    };
  }, [contentsRevision, cwd, enabled, environmentId, relativePath, workspaceMutationId]);

  const applyToContainer = (fileContainer: HTMLElement, phase: string) => {
    if (phase === "unmount") {
      containersRef.current.delete(fileContainer);
      return;
    }
    containersRef.current.add(fileContainer);
    applyMarksToShadowRoot(fileContainer.shadowRoot ?? fileContainer, marksRef.current);
  };

  return { applyToContainer };
}
