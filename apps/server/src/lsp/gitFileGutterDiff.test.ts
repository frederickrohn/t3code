import { describe, expect, it } from "@effect/vitest";

import { parseUnifiedZeroDiffMarks } from "./gitFileGutterDiff.ts";

describe("parseUnifiedZeroDiffMarks", () => {
  it("parses added, modified, and deleted hunks from unified=0 diff output", () => {
    const sampleDiff = [
      "diff --git a/example.ts b/example.ts",
      "--- a/example.ts",
      "+++ b/example.ts",
      "@@ -3,0 +4,2 @@",
      "+const a = 1;",
      "+const b = 2;",
      "@@ -10 +12 @@",
      "-const oldValue = 1;",
      "+const newValue = 2;",
      "@@ -20,3 +21,0 @@",
      "-removed1",
      "-removed2",
      "-removed3",
    ].join("\n");

    expect(parseUnifiedZeroDiffMarks(sampleDiff)).toEqual([
      { line: 4, kind: "added" },
      { line: 5, kind: "added" },
      { line: 12, kind: "modified" },
      { line: 21, kind: "deleted" },
    ]);
  });
});
