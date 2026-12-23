/* oxlint-disable effecttsgo/node-builtin-import -- spawns temp git repos/worktrees to test same-repo guardrails */
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "@effect/vitest";

import { validateSameRepoWorktreeTarget } from "./sameRepoWorktreeGuard.ts";

function runGit(cwd: string, args: ReadonlyArray<string>): Promise<void> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile("git", [...args], { cwd }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

describe("validateSameRepoWorktreeTarget", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const directory of tempDirs) {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("allows existing worktrees of the same repo and rejects unrelated directories", async () => {
    const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-wt-guard-"));
    tempDirs.push(root);

    const repoDir = NodePath.join(root, "repo");
    const worktreeDir = NodePath.join(root, "repo-wt");
    const unrelatedDir = NodePath.join(root, "unrelated");
    await NodeFSP.mkdir(repoDir);
    await NodeFSP.mkdir(unrelatedDir);

    await runGit(repoDir, ["init", "-b", "master"]);
    await runGit(repoDir, ["config", "user.email", "test@example.com"]);
    await runGit(repoDir, ["config", "user.name", "Test"]);
    await NodeFSP.writeFile(NodePath.join(repoDir, "README.md"), "hello\n");
    await runGit(repoDir, ["add", "."]);
    await runGit(repoDir, ["commit", "-m", "init"]);
    await runGit(repoDir, ["worktree", "add", "-b", "feat/pr", worktreeDir]);

    const allowedWorktree = await validateSameRepoWorktreeTarget({
      projectRoot: repoDir,
      targetPath: worktreeDir,
    });
    expect(allowedWorktree.ok).toBe(true);
    if (allowedWorktree.ok) {
      expect(allowedWorktree.isMainCheckout).toBe(false);
    }

    const allowedMain = await validateSameRepoWorktreeTarget({
      projectRoot: repoDir,
      targetPath: repoDir,
    });
    expect(allowedMain.ok).toBe(true);
    if (allowedMain.ok) {
      expect(allowedMain.isMainCheckout).toBe(true);
    }

    const rejectedUnrelated = await validateSameRepoWorktreeTarget({
      projectRoot: repoDir,
      targetPath: unrelatedDir,
    });
    expect(rejectedUnrelated.ok).toBe(false);
  });
});
