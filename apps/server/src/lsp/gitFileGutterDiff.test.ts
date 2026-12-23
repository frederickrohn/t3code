/* oxlint-disable effecttsgo/node-builtin-import -- spawns real temporary git repos to test gutter diff edge cases */
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "@effect/vitest";

import { parseUnifiedZeroDiffMarks, resolveGitFileGutterDiff } from "./gitFileGutterDiff.ts";

function runGit(cwd: string, args: ReadonlyArray<string>): Promise<void> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile("git", [...args], { cwd }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

describe("parseUnifiedZeroDiffMarks", () => {
  it("parses added, modified, mixed modify+add, deleted-above, and deleted hunks", () => {
    const sampleDiff = [
      "diff --git a/example.ts b/example.ts",
      "--- a/example.ts",
      "+++ b/example.ts",
      "@@ -1,2 +0,0 @@",
      "-top1",
      "-top2",
      "@@ -3,0 +2,2 @@",
      "+const a = 1;",
      "+const b = 2;",
      "@@ -10,2 +10,4 @@",
      "-const old1 = 1;",
      "-const old2 = 2;",
      "+const new1 = 1;",
      "+const new2 = 2;",
      "+const extra1 = 3;",
      "+const extra2 = 4;",
      "@@ -20,3 +21,0 @@",
      "-removed1",
      "-removed2",
      "-removed3",
    ].join("\n");

    expect(parseUnifiedZeroDiffMarks(sampleDiff)).toEqual([
      { line: 1, kind: "deleted-above" },
      { line: 2, kind: "added" },
      { line: 3, kind: "added" },
      { line: 10, kind: "modified" },
      { line: 11, kind: "modified" },
      { line: 12, kind: "added" },
      { line: 13, kind: "added" },
      { line: 21, kind: "deleted" },
    ]);
  });
});

describe("resolveGitFileGutterDiff", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const directory of tempDirs) {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  async function initRepoWithMaster(): Promise<string> {
    const repoDir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-gutter-git-"));
    tempDirs.push(repoDir);
    await runGit(repoDir, ["init", "-b", "master"]);
    await runGit(repoDir, ["config", "user.email", "test@example.com"]);
    await runGit(repoDir, ["config", "user.name", "Test"]);
    await NodeFSP.writeFile(NodePath.join(repoDir, ".gitignore"), "ignored.log\n");
    await NodeFSP.writeFile(
      NodePath.join(repoDir, "app.ts"),
      "line1\nline2\nline3\nline4\nline5\n",
    );
    await runGit(repoDir, ["add", "."]);
    await runGit(repoDir, ["commit", "-m", "initial"]);
    return repoDir;
  }

  it("handles unmodified files, uncommitted edits, branch commits vs master, untracked, and ignored files", async () => {
    const repoDir = await initRepoWithMaster();

    // 1. Clean file on master -> no marks.
    const clean = await resolveGitFileGutterDiff({ cwd: repoDir, relativePath: "app.ts" });
    expect(clean.marks).toEqual([]);

    // 2. Feature branch with a committed change + an uncommitted edit -> shows both vs master.
    await runGit(repoDir, ["checkout", "-b", "feat/test"]);
    await NodeFSP.writeFile(
      NodePath.join(repoDir, "app.ts"),
      "line1\nline2-edited\nline3\nline4\nline5\n",
    );
    await runGit(repoDir, ["add", "app.ts"]);
    await runGit(repoDir, ["commit", "-m", "modify line2"]);

    await NodeFSP.writeFile(
      NodePath.join(repoDir, "app.ts"),
      "line1\nline2-edited\nline3\nline4\nline5\nline6-added\n",
    );
    const branchPlusUncommitted = await resolveGitFileGutterDiff({
      cwd: repoDir,
      relativePath: "app.ts",
    });
    expect(branchPlusUncommitted.marks).toEqual([
      { line: 2, kind: "modified", scope: "branch" },
      { line: 6, kind: "added", scope: "uncommitted" },
    ]);

    // 3. Reverting working tree back to master while branch HEAD still has the commit -> shows uncommitted vs HEAD.
    await NodeFSP.writeFile(
      NodePath.join(repoDir, "app.ts"),
      "line1\nline2\nline3\nline4\nline5\n",
    );
    const revertedInWorkingTree = await resolveGitFileGutterDiff({
      cwd: repoDir,
      relativePath: "app.ts",
    });
    expect(revertedInWorkingTree.marks).toEqual([
      { line: 2, kind: "modified", scope: "uncommitted" },
    ]);

    // 3b. Once committed back to match master -> all marks disappear.
    await runGit(repoDir, ["add", "app.ts"]);
    await runGit(repoDir, ["commit", "-m", "revert line2"]);
    const revertedCommitted = await resolveGitFileGutterDiff({
      cwd: repoDir,
      relativePath: "app.ts",
    });
    expect(revertedCommitted.marks).toEqual([]);

    // 4. Untracked new file -> all lines marked added.
    await NodeFSP.writeFile(NodePath.join(repoDir, "new.ts"), "a\nb\nc\n");
    const untracked = await resolveGitFileGutterDiff({ cwd: repoDir, relativePath: "new.ts" });
    expect(untracked.marks).toEqual([
      { line: 1, kind: "added", scope: "uncommitted" },
      { line: 2, kind: "added", scope: "uncommitted" },
      { line: 3, kind: "added", scope: "uncommitted" },
    ]);

    // 5. Gitignored file -> no marks.
    await NodeFSP.writeFile(NodePath.join(repoDir, "ignored.log"), "secret\n");
    const ignored = await resolveGitFileGutterDiff({
      cwd: repoDir,
      relativePath: "ignored.log",
    });
    expect(ignored.marks).toEqual([]);

    // 6. Deleting line 1 -> deleted-above marker on line 1.
    await NodeFSP.writeFile(NodePath.join(repoDir, "app.ts"), "line2\nline3\nline4\nline5\n");
    const deletedTop = await resolveGitFileGutterDiff({ cwd: repoDir, relativePath: "app.ts" });
    expect(deletedTop.marks).toEqual([{ line: 1, kind: "deleted-above", scope: "uncommitted" }]);
  });
});
