/* oxlint-disable effecttsgo/node-builtin-import -- runs read-only git worktree list to verify same-repository worktree attachment */
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const GIT_TIMEOUT_MS = 5000;

function expandTilde(inputPath: string): string {
  if (inputPath === "~") return NodeOS.homedir();
  if (inputPath.startsWith("~/")) {
    return NodePath.join(NodeOS.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function execGit(cwd: string, args: ReadonlyArray<string>): Promise<string | null> {
  return new Promise((resolve) => {
    NodeChildProcess.execFile(
      "git",
      [...args],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 2 * 1024 * 1024 },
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

export async function listSameRepoWorktreeRealPaths(projectRoot: string): Promise<string[]> {
  const output = await execGit(projectRoot, ["worktree", "list", "--porcelain"]);
  if (!output) return [];

  const paths: string[] = [];
  for (const line of output.split(/\r\n|\r|\n/)) {
    if (!line.startsWith("worktree ")) continue;
    const rawPath = line.slice("worktree ".length).trim();
    if (!rawPath) continue;
    try {
      paths.push(await NodeFSP.realpath(rawPath));
    } catch {
      // Skip stale worktree entries that no longer exist on disk.
    }
  }
  return paths;
}

export async function validateSameRepoWorktreeTarget(input: {
  readonly projectRoot: string;
  readonly targetPath: string;
}): Promise<
  | {
      readonly ok: true;
      readonly resolvedTargetPath: string;
      readonly resolvedProjectRoot: string;
      readonly isMainCheckout: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: string;
    }
> {
  const expandedTarget = expandTilde(input.targetPath.trim());
  if (!NodePath.isAbsolute(expandedTarget)) {
    return { ok: false, reason: "Target worktree path must be an absolute path." };
  }

  let resolvedTargetPath: string;
  try {
    const stat = await NodeFSP.stat(expandedTarget);
    if (!stat.isDirectory()) {
      return { ok: false, reason: `Target path is not a directory: ${expandedTarget}` };
    }
    resolvedTargetPath = await NodeFSP.realpath(expandedTarget);
  } catch {
    return { ok: false, reason: `Target directory does not exist: ${expandedTarget}` };
  }

  let resolvedProjectRoot: string;
  try {
    resolvedProjectRoot = await NodeFSP.realpath(input.projectRoot);
  } catch {
    resolvedProjectRoot = NodePath.resolve(input.projectRoot);
  }

  const allowedWorktrees = await listSameRepoWorktreeRealPaths(resolvedProjectRoot);
  if (!allowedWorktrees.includes(resolvedTargetPath)) {
    const knownList =
      allowedWorktrees.length > 0
        ? ` Known worktrees for this repo: ${allowedWorktrees.join(", ")}.`
        : "";
    return {
      ok: false,
      reason: `Refused to attach: '${resolvedTargetPath}' is not an existing git worktree of this repository.${knownList}`,
    };
  }

  return {
    ok: true,
    resolvedTargetPath,
    resolvedProjectRoot,
    isMainCheckout: resolvedTargetPath === resolvedProjectRoot,
  };
}
