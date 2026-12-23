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

const FALLBACK_BASE_BRANCHES = ["origin/master", "origin/main", "master", "main"] as const;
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
  gitCwd: string,
): Promise<{ readonly commit: string; readonly label: string } | null> {
  const candidates: string[] = [];

  // Prefer the repository's configured default remote branch (e.g. origin/master, origin/main, origin/develop).
  const originHead = await execGit(gitCwd, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (originHead && originHead.trim().length > 0) {
    candidates.push(originHead.trim());
  }
  for (const fallback of FALLBACK_BASE_BRANCHES) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  for (const candidate of candidates) {
    const mergeBase = await execGit(gitCwd, ["merge-base", "HEAD", candidate]);
    if (mergeBase && mergeBase.trim().length > 0) {
      return { commit: mergeBase.trim(), label: candidate };
    }
  }

  const head = await execGit(gitCwd, ["rev-parse", "--verify", "HEAD"]);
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
      const modifiedCount = Math.min(oldCount, newCount);
      for (let offset = 0; offset < modifiedCount && byLine.size < MAX_GUTTER_MARKS; offset += 1) {
        byLine.set(newStart + offset, "modified");
      }
      for (
        let offset = modifiedCount;
        offset < newCount && byLine.size < MAX_GUTTER_MARKS;
        offset += 1
      ) {
        byLine.set(newStart + offset, "added");
      }
    } else if (oldCount > 0 && newCount === 0 && byLine.size < MAX_GUTTER_MARKS) {
      if (newStart === 0) {
        if (!byLine.has(1)) {
          byLine.set(1, "deleted-above");
        }
      } else if (!byLine.has(newStart)) {
        byLine.set(newStart, "deleted");
      }
    }
  }

  return Array.from(byLine.entries())
    .sort((left, right) => left[0] - right[0])
    .map(([line, kind]) => ({ line, kind }));
}

async function markEntireFileAdded(absoluteFilePath: string): Promise<GitGutterLineMark[]> {
  try {
    const contents = await NodeFSP.readFile(absoluteFilePath, "utf8");
    if (contents.length === 0) return [];
    const lines = contents.split(/\r\n|\r|\n/);
    const lineCount =
      lines.length > 1 && lines.at(-1) === ""
        ? Math.min(MAX_GUTTER_MARKS, lines.length - 1)
        : Math.min(MAX_GUTTER_MARKS, lines.length);
    const marks: GitGutterLineMark[] = [];
    for (let line = 1; line <= lineCount; line += 1) {
      marks.push({ line, kind: "added" });
    }
    return marks;
  } catch {
    return [];
  }
}

export async function resolveGitFileGutterDiff(
  input: GitFileGutterDiffInput,
): Promise<GitFileGutterDiffResult> {
  if (NodePath.isAbsolute(input.relativePath)) {
    return { marks: [] };
  }

  const absoluteFilePath = NodePath.resolve(input.cwd, input.relativePath);
  const fileDirectory = NodePath.dirname(absoluteFilePath);
  const fileName = NodePath.basename(absoluteFilePath);

  // Confirm the file lives inside a git repository (works for worktrees and nested repos too).
  const isInsideRepo = await execGit(fileDirectory, ["rev-parse", "--is-inside-work-tree"]);
  if (isInsideRepo?.trim() !== "true") {
    return { marks: [] };
  }

  // Ignored files never show gutter bars.
  const ignored = await execGit(fileDirectory, ["check-ignore", "-q", "--", fileName]);
  if (ignored !== null) {
    return { marks: [] };
  }

  const base = await resolveBaseCommit(fileDirectory);
  if (!base) {
    // Repo with zero commits yet: treat existing non-ignored files as newly added.
    return { marks: await markEntireFileAdded(absoluteFilePath) };
  }

  const tracked = await execGit(fileDirectory, ["ls-files", "--error-unmatch", "--", fileName]);
  if (tracked === null) {
    return {
      baseRef: base.label,
      marks: (await markEntireFileAdded(absoluteFilePath)).map((mark) => ({
        ...mark,
        scope: "uncommitted" as const,
      })),
    };
  }

  const [branchDiffOutput, uncommittedDiffOutput] = await Promise.all([
    execGit(fileDirectory, ["diff", "--unified=0", "--no-color", base.commit, "--", fileName]),
    execGit(fileDirectory, ["diff", "--unified=0", "--no-color", "HEAD", "--", fileName]),
  ]);

  const branchMarks = branchDiffOutput ? parseUnifiedZeroDiffMarks(branchDiffOutput) : [];
  const uncommittedMarks = uncommittedDiffOutput
    ? parseUnifiedZeroDiffMarks(uncommittedDiffOutput)
    : [];

  const mergedByLine = new Map<number, GitGutterLineMark>();
  for (const mark of branchMarks) {
    mergedByLine.set(mark.line, { ...mark, scope: "branch" });
  }
  for (const mark of uncommittedMarks) {
    mergedByLine.set(mark.line, { ...mark, scope: "uncommitted" });
  }

  const marks = Array.from(mergedByLine.values()).sort((left, right) => left.line - right.line);

  return {
    baseRef: base.label,
    marks,
  };
}

export function getGitFileGutterDiff(
  input: GitFileGutterDiffInput,
): Effect.Effect<GitFileGutterDiffResult> {
  return Effect.promise(() => resolveGitFileGutterDiff(input));
}
