/* oxlint-disable effecttsgo/node-builtin-import -- spawns real temp workspace files for LSP subprocess tests */
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterEach, describe, expect, it } from "@effect/vitest";

import { LspManager } from "./LspManager.ts";

describe("LspManager", () => {
  const managers: LspManager[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const manager of managers) {
      manager.disposeAll();
    }
    managers.length = 0;
    for (const directory of tempDirs) {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("resolves cross-file TypeScript definitions via tsserver", async () => {
    const tempDir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-lsp-ts-"));
    tempDirs.push(tempDir);

    await NodeFSP.writeFile(
      NodePath.join(tempDir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "bundler" },
      }),
    );
    await NodeFSP.writeFile(
      NodePath.join(tempDir, "math.ts"),
      "export function addNumbers(left: number, right: number): number {\n  return left + right;\n}\n",
    );
    await NodeFSP.writeFile(
      NodePath.join(tempDir, "index.ts"),
      'import { addNumbers } from "./math";\nexport const total = addNumbers(1, 2);\n',
    );

    const manager = new LspManager();
    managers.push(manager);

    // Line 2, column 24 is inside `addNumbers` on `export const total = addNumbers(1, 2);`
    const result = await manager.resolveDefinition({
      cwd: tempDir,
      relativePath: "index.ts",
      line: 2,
      column: 24,
    });

    expect(result.locations.length).toBeGreaterThan(0);
    expect(result.locations[0]?.filePath).toBe("math.ts");
    expect(result.locations[0]?.line).toBe(1);
    expect(result.locations[0]?.preview).toContain("export function addNumbers");

    // Clicking on the definition itself returns callers/references.
    const references = await manager.resolveDefinition({
      cwd: tempDir,
      relativePath: "math.ts",
      line: 1,
      column: 18,
    });
    expect(references.kind).toBe("references");
    expect(references.locations.some((location) => location.filePath === "index.ts")).toBe(true);
  });

  it("resolves cross-file Python definitions via Pyright LSP", async () => {
    const tempDir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-lsp-py-"));
    tempDirs.push(tempDir);

    await NodeFSP.writeFile(
      NodePath.join(tempDir, "helper.py"),
      "def greet_user(name: str) -> str:\n    return f'Hello, {name}'\n",
    );
    await NodeFSP.writeFile(
      NodePath.join(tempDir, "main.py"),
      "from helper import greet_user\n\nmessage = greet_user('Fred')\n",
    );

    const manager = new LspManager();
    managers.push(manager);

    // Line 3, column 14 is inside `greet_user` on `message = greet_user('Fred')`
    const result = await manager.resolveDefinition({
      cwd: tempDir,
      relativePath: "main.py",
      line: 3,
      column: 14,
    });

    expect(result.locations.length).toBeGreaterThan(0);
    expect(result.locations[0]?.filePath).toBe("helper.py");
    expect(result.locations[0]?.line).toBe(1);
    expect(result.locations[0]?.preview).toContain("def greet_user");

    // Clicking on the definition itself returns callers/references.
    const references = await manager.resolveDefinition({
      cwd: tempDir,
      relativePath: "helper.py",
      line: 1,
      column: 6,
    });
    expect(references.kind).toBe("references");
    expect(references.locations.some((location) => location.filePath === "main.py")).toBe(true);
  });
});
