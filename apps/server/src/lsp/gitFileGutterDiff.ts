/* oxlint-disable effecttsgo/node-builtin-import -- runs read-only git diff subprocesses for file gutter marks */
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type {
  GitFileGutterDiffInput,
  GitFileGutterDiffResult,
  GitGutterLineMark,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

const BASE_BRANCH_CANDIDATES = ["origin/master", "origin/main", "master", "main"] as const;
const MAX_GUTTER_MARKS = 5000;
const GIT_TIMEOUT_MS = 5000;
const HUNK_HEADER_PATTERN = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm;

function execGit(cwd: string, args: ReadonlyArray<string>): Promise<string | null> {
  return new Promise((resolve) => {
    NodeChildProcess.execFile(
      "git",
      [...args],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        resolve(stdout);
      },
    );
  });
}

async function resolveBaseCommit(
  cwd: string,
): Promise<{ readonly commit: string; readonly label: string } | null> {
  for (const candidate of BASE_BRANCH_CANDIDATES) {
    const mergeBase = await execGit(cwd, ["merge-base", "HEAD", candidate]);
    if (mergeBase && mergeBase.trim().length > 0) {
      return { commit: mergeBase.trim(), label: candidate };
    }
  }
  const head = await execGit(cwd, ["rev-parse", "--verify", "HEAD"]);
  if (head && head.trim().length > 0) {
    return { commit: head.trim(), label: "HEAD" };
  }
  return null;
}

export function parseUnifiedZeroDiffMarks(diffOutput: string): GitGutterLineMark[] {
  const byLine = new Map<number, GitGutterLineMark["kind"]>();

  for (const match of diffOutput.matchAll(HUNK_HEADER_PATTERN)) {
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newStart = Number(match[3]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);

    if (oldCount === 0 && newCount > 0) {
      for (let offset = 0; offset < newCount && byLine.size < MAX_GUTTER_MARKS; offset += 1) {
        byLine.set(newStart + offset, "added");
      }
    } else if (oldCount > 0 && newCount > 0) {
      for (let offset = 0; offset < newCount && byLine.size < MAX_GUTTER_MARKS; offset += 1) {
        byLine.set(newStart + offset, "modified");
      }
    } else if (oldCount > 0 && newCount === 0 && byLine.size < MAX_GUTTER_MARKS) {
      const targetLine = Math.max(1, newStart);
      if (!byLine.has(targetLine)) {
        byLine.set(targetLine, "deleted");
      }
    }
  }

  return Array.from(byLine.entries())
    .sort((left, right) => left[0] - right[0])
    .map(([line, kind]) => ({ line, kind }));
}

export async function resolveGitFileGutterDiff(
  input: GitFileGutterDiffInput,
): Promise<GitFileGutterDiffResult> {
  if (NodePath.isAbsolute(input.relativePath)) {
    return { marks: [] };
  }

  const normalizedRelativePath = input.relativePath.replace(/\\/g, "/");
  const base = await resolveBaseCommit(input.cwd);
  if (!base) {
    return { marks: [] };
  }

  const tracked = await execGit(input.cwd, [
    "ls-files",
    "--error-unmatch",
    "--",
    normalizedRelativePath,
  ]);
  if (tracked === null) {
    // Untracked file: mark all lines as added if it is not ignored and exists on disk.
    const ignored = await execGit(input.cwd, ["check-ignore", "-q", "--", normalizedRelativePath]);
    if (ignored !== null) {
      return { baseRef: base.label, marks: [] };
    }
    try {
      const contents = await NodeFSP.readFile(
        NodePath.resolve(input.cwd, normalizedRelativePath),
        "utf8",
      );
      const lineCount = Math.min(MAX_GUTTER_MARKS, contents.split(/\r\n|\r|\n/).length);
      const marks: GitGutterLineMark[] = [];
      for (let line = 1; line <= lineCount; line += 1) {
        marks.push({ line, kind: "added" });
      }
      return { baseRef: base.label, marks };
    } catch {
      return { baseRef: base.label, marks: [] };
    }
  }

  const diffOutput = await execGit(input.cwd, [
    "diff",
    "--unified=0",
    "--no-color",
    base.commit,
    "--",
    normalizedRelativePath,
  ]);
  if (diffOutput === null) {
    return { baseRef: base.label, marks: [] };
  }

  return {
    baseRef: base.label,
    marks: parseUnifiedZeroDiffMarks(diffOutput),
  };
}

export function getGitFileGutterDiff(
  input: GitFileGutterDiffInput,
): Effect.Effect<GitFileGutterDiffResult> {
  return Effect.promise(() => resolveGitFileGutterDiff(input));
}
