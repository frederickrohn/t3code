/* oxlint-disable effecttsgo/node-builtin-import -- uses temp directory for isolated trace-history SQLite tests */
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "@effect/vitest";

import { FileTraceStore, MAX_TRACE_ENTRIES_PER_THREAD } from "./FileTraceStore.ts";

describe("FileTraceStore", () => {
  const tempDirs: string[] = [];
  const stores: FileTraceStore[] = [];

  afterEach(async () => {
    for (const store of stores) {
      store.close();
    }
    stores.length = 0;
    for (const directory of tempDirs) {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("caps each thread at 100 FIFO entries, isolates threads, and clears on settle/delete", async () => {
    const tempDir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-trace-store-"));
    tempDirs.push(tempDir);
    const store = new FileTraceStore(NodePath.join(tempDir, "trace-history.sqlite"));
    stores.push(store);

    for (let index = 1; index <= MAX_TRACE_ENTRIES_PER_THREAD + 15; index += 1) {
      store.record({
        threadId: "thread-a",
        cwd: "/work/repo",
        action: "go-to-definition",
        fromFile: "src/caller.ts",
        fromLine: index,
        symbol: `fn${index}`,
        toFile: `src/file-${index}.ts`,
        toLine: index,
      });
    }

    store.record({
      threadId: "thread-b",
      cwd: "/work/other",
      action: "open-file",
      toFile: "README.md",
    });

    const threadAEvents = store.list("thread-a");
    expect(threadAEvents.length).toBe(MAX_TRACE_ENTRIES_PER_THREAD);
    expect(threadAEvents[0]?.toFile).toBe("src/file-16.ts");
    expect(threadAEvents.at(-1)?.toFile).toBe(`src/file-${MAX_TRACE_ENTRIES_PER_THREAD + 15}.ts`);

    expect(store.list("thread-b").length).toBe(1);

    // Clearing thread-a on settle leaves thread-b untouched.
    store.clearThread("thread-a");
    expect(store.list("thread-a")).toEqual([]);
    expect(store.list("thread-b").length).toBe(1);
  });
});
