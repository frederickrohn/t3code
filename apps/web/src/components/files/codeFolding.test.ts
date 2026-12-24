import { describe, expect, it } from "@effect/vitest";

import { computeFoldRegions } from "./codeFolding";

describe("computeFoldRegions", () => {
  it("computes top-level and nested fold regions for TypeScript", () => {
    const sample = [
      "export function outer() {",
      "  const x = 1;",
      "  if (x > 0) {",
      "    return x;",
      "  }",
      "  return 0;",
      "}",
      "",
      "export class Helper {",
      "  run() {",
      "    return true;",
      "  }",
      "}",
    ].join("\n");

    expect(computeFoldRegions(sample)).toEqual([
      { startLine: 1, endLine: 7, level: 1 },
      { startLine: 3, endLine: 5, level: 2 },
      { startLine: 9, endLine: 13, level: 1 },
      { startLine: 10, endLine: 12, level: 2 },
    ]);
  });

  it("computes top-level and nested fold regions for Python", () => {
    const sample = [
      "def process(items):",
      "    for item in items:",
      "        print(item)",
      "    return len(items)",
      "",
      "class Worker:",
      "    def start(self):",
      "        pass",
    ].join("\n");

    expect(computeFoldRegions(sample)).toEqual([
      { startLine: 1, endLine: 4, level: 1 },
      { startLine: 2, endLine: 3, level: 2 },
      { startLine: 6, endLine: 8, level: 1 },
      { startLine: 7, endLine: 8, level: 2 },
    ]);
  });
});
