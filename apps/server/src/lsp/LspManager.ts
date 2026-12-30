/* oxlint-disable effecttsgo/node-builtin-import effecttsgo/global-date effecttsgo/global-timers -- manages long-lived stdio LSP subprocesses directly */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import type {
  LspDefinitionInput,
  LspDefinitionLocation,
  LspDefinitionResult,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

const MAX_ACTIVE_SERVERS = 3;
const SERVER_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15 * 1000;

const TYPESCRIPT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

const PYTHON_EXTENSIONS = new Set([".py", ".pyi"]);

type SupportedLanguage = "typescript" | "python";

interface RawDefinitionLocation {
  readonly filePath: string;
  readonly line: number;
  readonly column: number;
}

interface LspSession {
  readonly key: string;
  lastUsedAt: number;
  idleTimer: ReturnType<typeof setTimeout> | null;
  definition(filePath: string, line: number, column: number): Promise<RawDefinitionLocation[]>;
  references(filePath: string, line: number, column: number): Promise<RawDefinitionLocation[]>;
  dispose(): void;
}

function detectLanguage(filePath: string): SupportedLanguage | null {
  const extension = NodePath.extname(filePath).toLowerCase();
  if (TYPESCRIPT_EXTENSIONS.has(extension)) return "typescript";
  if (PYTHON_EXTENSIONS.has(extension)) return "python";
  return null;
}

function resolveTargetFilePath(cwd: string, relativePath: string): string {
  if (NodePath.isAbsolute(relativePath)) {
    return NodePath.normalize(relativePath);
  }
  return NodePath.resolve(cwd, relativePath);
}

function formatResultFilePath(cwd: string, absoluteFilePath: string): string {
  const resolvedCwd = NodePath.resolve(cwd);
  const resolvedTarget = NodePath.resolve(absoluteFilePath);
  const relative = NodePath.relative(resolvedCwd, resolvedTarget);
  if (relative !== "" && !relative.startsWith("..") && !NodePath.isAbsolute(relative)) {
    return relative.split(NodePath.sep).join("/");
  }
  return resolvedTarget;
}

function findNearestAncestorWithAny(
  startDirectory: string,
  stopDirectory: string,
  candidates: ReadonlyArray<string>,
): string | null {
  const normalizedStop = NodePath.resolve(stopDirectory);
  let current = NodePath.resolve(startDirectory);
  while (true) {
    for (const candidate of candidates) {
      if (NodeFS.existsSync(NodePath.join(current, candidate))) {
        return current;
      }
    }
    if (current === normalizedStop) break;
    const parent = NodePath.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

function findTsServerScript(startDirectory: string): string | null {
  let current = NodePath.resolve(startDirectory);
  while (true) {
    const candidate = NodePath.join(current, "node_modules", "typescript", "lib", "tsserver.js");
    if (NodeFS.existsSync(candidate)) {
      return candidate;
    }
    const parent = NodePath.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  // Fall back to T3 Code's own node_modules (including pnpm virtual store).
  try {
    const resolved = NodeURL.fileURLToPath(import.meta.resolve("typescript/lib/tsserver.js"));
    if (NodeFS.existsSync(resolved)) {
      return resolved;
    }
  } catch {
    // ignore if unresolvable
  }

  let ownCurrent = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));
  while (true) {
    const direct = NodePath.join(ownCurrent, "node_modules", "typescript", "lib", "tsserver.js");
    if (NodeFS.existsSync(direct)) {
      return direct;
    }
    const pnpmStore = NodePath.join(ownCurrent, "node_modules", ".pnpm");
    try {
      const entries = NodeFS.readdirSync(pnpmStore);
      const tsEntry = entries.find((entry) => entry.startsWith("typescript@"));
      if (tsEntry) {
        const candidate = NodePath.join(
          pnpmStore,
          tsEntry,
          "node_modules",
          "typescript",
          "lib",
          "tsserver.js",
        );
        if (NodeFS.existsSync(candidate)) {
          return candidate;
        }
      }
    } catch {
      // ignore
    }
    const parent = NodePath.dirname(ownCurrent);
    if (parent === ownCurrent) break;
    ownCurrent = parent;
  }

  // Fall back to Cursor / VS Code bundled tsserver on macOS.
  const editorCandidates = [
    "/Applications/Cursor.app/Contents/Resources/app/extensions/node_modules/typescript/lib/tsserver.js",
    "/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/tsserver.js",
  ];
  for (const candidate of editorCandidates) {
    if (NodeFS.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function findExecutableOnPath(executableName: string): string | null {
  const pathEnv = process.env.PATH ?? "";
  for (const directory of pathEnv.split(NodePath.delimiter)) {
    if (!directory) continue;
    const candidate = NodePath.join(directory, executableName);
    try {
      NodeFS.accessSync(candidate, NodeFS.constants.X_OK);
      return candidate;
    } catch {
      // keep searching
    }
  }
  return null;
}

function findPyrightCommand(): { readonly command: string; readonly args: string[] } | null {
  for (const binaryName of ["basedpyright-langserver", "pyright-langserver"]) {
    const found = findExecutableOnPath(binaryName);
    if (found) {
      return { command: found, args: ["--stdio"] };
    }
  }

  // Reuse an existing local Cursor or VS Code Pyright extension if installed.
  const extensionRoots = [
    NodePath.join(NodeOS.homedir(), ".cursor", "extensions"),
    NodePath.join(NodeOS.homedir(), ".vscode", "extensions"),
  ];
  const candidates: string[] = [];
  for (const root of extensionRoots) {
    let entries: string[];
    try {
      entries = NodeFS.readdirSync(root);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.toLowerCase().includes("pyright")) continue;
      const serverScript = NodePath.join(root, entry, "dist", "server.js");
      if (NodeFS.existsSync(serverScript)) {
        candidates.push(serverScript);
      }
    }
  }
  candidates.sort();
  const latest = candidates.at(-1);
  if (latest) {
    return { command: process.execPath, args: [latest, "--stdio"] };
  }

  return null;
}

function findPythonProjectRoot(filePath: string, cwd: string): string {
  const startDirectory = NodePath.dirname(filePath);
  // Stop at the file's own git root when the file lives in another worktree outside `cwd`.
  const gitRoot = findNearestAncestorWithAny(startDirectory, NodePath.parse(startDirectory).root, [
    ".git",
  ]);
  const stopDirectory = gitRoot ?? cwd;
  const found = findNearestAncestorWithAny(startDirectory, stopDirectory, [
    "pyrightconfig.json",
    "pyproject.toml",
    "setup.py",
    "requirements.txt",
    "Pipfile",
    ".python-version",
    ".venv",
    "venv",
  ]);
  return found ?? gitRoot ?? NodePath.resolve(cwd);
}

function findPythonExecutable(projectRoot: string, cwd: string): string | null {
  const venvRelativePaths = [
    NodePath.join(".venv", "bin", "python"),
    NodePath.join("venv", "bin", "python"),
    NodePath.join("env", "bin", "python"),
    NodePath.join(".venv", "Scripts", "python.exe"),
    NodePath.join("venv", "Scripts", "python.exe"),
    NodePath.join("env", "Scripts", "python.exe"),
  ];

  // Check pyenv virtualenvs matching the project folder name (e.g. `knowstory-ai-3.11`) or `.python-version`.
  const pyenvVersionsDir = NodePath.join(NodeOS.homedir(), ".pyenv", "versions");
  if (NodeFS.existsSync(pyenvVersionsDir)) {
    let pyenvEntries: string[] = [];
    try {
      pyenvEntries = NodeFS.readdirSync(pyenvVersionsDir);
    } catch {
      pyenvEntries = [];
    }

    const pythonVersionFile = NodePath.join(projectRoot, ".python-version");
    let pinnedVersion = "";
    try {
      pinnedVersion = NodeFS.readFileSync(pythonVersionFile, "utf8").trim();
    } catch {
      pinnedVersion = "";
    }

    // 1. Exact `.python-version` virtualenv name in ~/.pyenv/versions/<name>/bin/python
    if (pinnedVersion) {
      const exactPyenv = NodePath.join(pyenvVersionsDir, pinnedVersion, "bin", "python");
      if (NodeFS.existsSync(exactPyenv)) {
        return exactPyenv;
      }
    }

    // 2. Named pyenv virtualenv matching `<projectFolderName>` (e.g. `knowstory-ai-3.11` for `knowstory-ai`).
    const folderName = NodePath.basename(projectRoot).toLowerCase();
    const matchingEnvs = pyenvEntries
      .filter((entry) => {
        const lower = entry.toLowerCase();
        return (
          lower === folderName ||
          lower.startsWith(`${folderName}-`) ||
          lower.startsWith(`${folderName}_`)
        );
      })
      .sort()
      .reverse();
    const preferredEnv =
      (pinnedVersion ? matchingEnvs.find((entry) => entry.includes(pinnedVersion)) : undefined) ??
      matchingEnvs[0];
    if (preferredEnv) {
      const pyenvPython = NodePath.join(pyenvVersionsDir, preferredEnv, "bin", "python");
      if (NodeFS.existsSync(pyenvPython)) {
        return pyenvPython;
      }
    }
  }

  const rootWithVenv = findNearestAncestorWithAny(projectRoot, cwd, venvRelativePaths);
  if (rootWithVenv) {
    for (const relativePath of venvRelativePaths) {
      const candidate = NodePath.join(rootWithVenv, relativePath);
      if (NodeFS.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function findTypeScriptProjectRoot(filePath: string, cwd: string): string {
  const startDirectory = NodePath.dirname(filePath);
  const gitRoot = findNearestAncestorWithAny(startDirectory, NodePath.parse(startDirectory).root, [
    ".git",
  ]);
  const stopDirectory = gitRoot ?? cwd;
  const found = findNearestAncestorWithAny(startDirectory, stopDirectory, [
    "tsconfig.json",
    "jsconfig.json",
    "package.json",
  ]);
  return found ?? gitRoot ?? NodePath.resolve(cwd);
}

class ContentLengthMessageReader {
  #buffer: Buffer = Buffer.alloc(0);
  readonly #onMessage: (message: unknown) => void;

  constructor(onMessage: (message: unknown) => void) {
    this.#onMessage = onMessage;
  }

  push(chunk: Buffer) {
    this.#buffer = this.#buffer.length === 0 ? chunk : Buffer.concat([this.#buffer, chunk]);
    while (true) {
      const headerEnd = this.#buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const headerText = this.#buffer.subarray(0, headerEnd).toString("ascii");
      const lengthMatch = /Content-Length:\s*(\d+)/i.exec(headerText);
      if (!lengthMatch) {
        this.#buffer = this.#buffer.subarray(headerEnd + 4);
        continue;
      }
      const contentLength = Number(lengthMatch[1]);
      const bodyStart = headerEnd + 4;
      const bodyEnd = bodyStart + contentLength;
      if (this.#buffer.length < bodyEnd) return;
      const bodyText = this.#buffer.subarray(bodyStart, bodyEnd).toString("utf8");
      this.#buffer = this.#buffer.subarray(bodyEnd);
      try {
        this.#onMessage(JSON.parse(bodyText));
      } catch {
        // Ignore malformed frames
      }
    }
  }
}

class TsServerSession implements LspSession {
  readonly key: string;
  lastUsedAt = Date.now();
  idleTimer: ReturnType<typeof setTimeout> | null = null;

  readonly #process: NodeChildProcess.ChildProcessWithoutNullStreams;
  readonly #pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (reason: unknown) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly #openedFileMtimes = new Map<string, number>();
  #nextSequence = 1;
  #disposed = false;

  constructor(key: string, tsServerPath: string, projectRoot: string) {
    this.key = key;
    this.#process = NodeChildProcess.spawn(process.execPath, [tsServerPath], {
      cwd: projectRoot,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, TSS_LOG: "" },
    });

    const reader = new ContentLengthMessageReader((message) => {
      if (typeof message !== "object" || message === null) return;
      const record = message as Record<string, unknown>;
      if (record.type !== "response") return;
      const requestSequence = record.request_seq;
      if (typeof requestSequence !== "number") return;
      const pending = this.#pending.get(requestSequence);
      if (!pending) return;
      this.#pending.delete(requestSequence);
      clearTimeout(pending.timer);
      if (record.success === false) {
        pending.reject(
          new Error(typeof record.message === "string" ? record.message : "tsserver error"),
        );
      } else {
        pending.resolve(record.body);
      }
    });

    this.#process.stdout.on("data", (chunk: Buffer) => reader.push(chunk));
    this.#process.on("exit", () => this.#rejectAll(new Error("tsserver exited")));
    this.#process.on("error", (error) => this.#rejectAll(error));
  }

  #rejectAll(error: Error) {
    this.#disposed = true;
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }

  #sendNotification(command: string, args: Record<string, unknown>) {
    if (this.#disposed) return;
    const sequence = this.#nextSequence++;
    const payload = JSON.stringify({ seq: sequence, type: "request", command, arguments: args });
    this.#process.stdin.write(`${payload}\n`);
  }

  #sendRequest(command: string, args: Record<string, unknown>): Promise<unknown> {
    if (this.#disposed) {
      return Promise.reject(new Error("tsserver session is closed"));
    }
    const sequence = this.#nextSequence++;
    const payload = JSON.stringify({ seq: sequence, type: "request", command, arguments: args });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(sequence);
        reject(new Error(`tsserver ${command} timed out`));
      }, REQUEST_TIMEOUT_MS);
      this.#pending.set(sequence, { resolve, reject, timer });
      this.#process.stdin.write(`${payload}\n`);
    });
  }

  async #ensureFileOpen(filePath: string) {
    const stat = await NodeFSP.stat(filePath);
    const previousMtime = this.#openedFileMtimes.get(filePath);
    if (previousMtime === stat.mtimeMs) return;
    const fileContent = await NodeFSP.readFile(filePath, "utf8");
    if (previousMtime !== undefined) {
      this.#sendNotification("close", { file: filePath });
    }
    this.#sendNotification("open", { file: filePath, fileContent });
    this.#openedFileMtimes.set(filePath, stat.mtimeMs);
  }

  async definition(
    filePath: string,
    line: number,
    column: number,
  ): Promise<RawDefinitionLocation[]> {
    this.lastUsedAt = Date.now();
    await this.#ensureFileOpen(filePath);
    const body = (await this.#sendRequest("definitionAndBoundSpan", {
      file: filePath,
      line,
      offset: column,
    })) as
      | {
          definitions?: ReadonlyArray<{
            file?: string;
            start?: { line?: number; offset?: number };
          }>;
        }
      | undefined;

    const definitions = body?.definitions ?? [];
    const results: RawDefinitionLocation[] = [];
    for (const definition of definitions) {
      if (
        typeof definition.file === "string" &&
        typeof definition.start?.line === "number" &&
        typeof definition.start?.offset === "number"
      ) {
        results.push({
          filePath: definition.file,
          line: definition.start.line,
          column: definition.start.offset,
        });
      }
    }
    return results;
  }

  async references(
    filePath: string,
    line: number,
    column: number,
  ): Promise<RawDefinitionLocation[]> {
    this.lastUsedAt = Date.now();
    await this.#ensureFileOpen(filePath);
    const body = (await this.#sendRequest("references", {
      file: filePath,
      line,
      offset: column,
    })) as
      | {
          refs?: ReadonlyArray<{
            file?: string;
            isDefinition?: boolean;
            start?: { line?: number; offset?: number };
          }>;
        }
      | undefined;

    const references = body?.refs ?? [];
    const results: RawDefinitionLocation[] = [];
    for (const reference of references) {
      if (reference.isDefinition) continue;
      if (
        typeof reference.file === "string" &&
        typeof reference.start?.line === "number" &&
        typeof reference.start?.offset === "number"
      ) {
        results.push({
          filePath: reference.file,
          line: reference.start.line,
          column: reference.start.offset,
        });
      }
    }
    return results;
  }

  dispose() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.#rejectAll(new Error("tsserver session disposed"));
    try {
      this.#process.kill();
    } catch {
      // ignore
    }
  }
}

class JsonRpcLspSession implements LspSession {
  readonly key: string;
  lastUsedAt = Date.now();
  idleTimer: ReturnType<typeof setTimeout> | null = null;

  readonly #process: NodeChildProcess.ChildProcessWithoutNullStreams;
  readonly #pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (reason: unknown) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly #openedFiles = new Map<string, { version: number; mtimeMs: number }>();
  readonly #ready: Promise<void>;
  readonly #languageId: string;
  #nextId = 1;
  #disposed = false;

  constructor(
    key: string,
    command: string,
    args: string[],
    projectRoot: string,
    languageId: string,
    pythonPath: string | null,
  ) {
    this.key = key;
    this.#languageId = languageId;
    this.#process = NodeChildProcess.spawn(command, args, {
      cwd: projectRoot,
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });

    const reader = new ContentLengthMessageReader((message) => {
      if (typeof message !== "object" || message === null) return;
      const record = message as Record<string, unknown>;
      // Respond to server-to-client requests (e.g., workspace/configuration) with the configured pythonPath.
      if (typeof record.method === "string" && record.id !== undefined) {
        if (record.method === "workspace/configuration") {
          const params = record.params as
            | { items?: ReadonlyArray<{ section?: string }> }
            | undefined;
          const items = params?.items ?? [];
          const result = items.map((item) => {
            if (item.section === "python" && pythonPath) {
              return { pythonPath };
            }
            return {};
          });
          this.#writeFrame({ jsonrpc: "2.0", id: record.id, result });
          return;
        }
        this.#writeFrame({ jsonrpc: "2.0", id: record.id, result: null });
        return;
      }
      if (typeof record.id !== "number") return;
      const pending = this.#pending.get(record.id);
      if (!pending) return;
      this.#pending.delete(record.id);
      clearTimeout(pending.timer);
      if (record.error) {
        pending.reject(new Error(JSON.stringify(record.error)));
      } else {
        pending.resolve(record.result);
      }
    });

    this.#process.stdout.on("data", (chunk: Buffer) => reader.push(chunk));
    this.#process.on("exit", () => this.#rejectAll(new Error("LSP server exited")));
    this.#process.on("error", (error) => this.#rejectAll(error));

    this.#ready = this.#initialize(projectRoot, pythonPath);
  }

  #rejectAll(error: Error) {
    this.#disposed = true;
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }

  #writeFrame(message: Record<string, unknown>) {
    if (this.#disposed) return;
    const body = Buffer.from(JSON.stringify(message), "utf8");
    const header = Buffer.from(`Content-Length: ${body.byteLength}\r\n\r\n`, "ascii");
    this.#process.stdin.write(Buffer.concat([header, body]));
  }

  #sendNotification(method: string, params: unknown) {
    this.#writeFrame({ jsonrpc: "2.0", method, params });
  }

  #sendRequest(method: string, params: unknown): Promise<unknown> {
    if (this.#disposed) {
      return Promise.reject(new Error("LSP session is closed"));
    }
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`LSP ${method} timed out`));
      }, REQUEST_TIMEOUT_MS);
      this.#pending.set(id, { resolve, reject, timer });
      this.#writeFrame({ jsonrpc: "2.0", id, method, params });
    });
  }

  async #initialize(projectRoot: string, pythonPath: string | null) {
    const rootUri = NodeURL.pathToFileURL(projectRoot).href;
    await this.#sendRequest("initialize", {
      processId: process.pid,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: NodePath.basename(projectRoot) }],
      capabilities: {
        textDocument: {
          definition: { linkSupport: true },
        },
        workspace: {
          configuration: true,
        },
      },
      initializationOptions: pythonPath ? { pythonPath } : {},
    });
    this.#sendNotification("initialized", {});
    if (pythonPath) {
      this.#sendNotification("workspace/didChangeConfiguration", {
        settings: {
          python: {
            pythonPath,
          },
        },
      });
    }
  }

  async #ensureFileOpen(filePath: string) {
    const stat = await NodeFSP.stat(filePath);
    const uri = NodeURL.pathToFileURL(filePath).href;
    const existing = this.#openedFiles.get(filePath);
    if (existing && existing.mtimeMs === stat.mtimeMs) return;
    const text = await NodeFSP.readFile(filePath, "utf8");
    if (!existing) {
      this.#sendNotification("textDocument/didOpen", {
        textDocument: {
          uri,
          languageId: this.#languageId,
          version: 1,
          text,
        },
      });
      this.#openedFiles.set(filePath, { version: 1, mtimeMs: stat.mtimeMs });
    } else {
      const nextVersion = existing.version + 1;
      this.#sendNotification("textDocument/didChange", {
        textDocument: { uri, version: nextVersion },
        contentChanges: [{ text }],
      });
      this.#openedFiles.set(filePath, { version: nextVersion, mtimeMs: stat.mtimeMs });
    }
  }

  async definition(
    filePath: string,
    line: number,
    column: number,
  ): Promise<RawDefinitionLocation[]> {
    this.lastUsedAt = Date.now();
    await this.#ready;
    await this.#ensureFileOpen(filePath);

    const uri = NodeURL.pathToFileURL(filePath).href;
    const result = await this.#sendRequest("textDocument/definition", {
      textDocument: { uri },
      position: {
        line: Math.max(0, line - 1),
        character: Math.max(0, column - 1),
      },
    });

    if (!result) return [];
    const items = Array.isArray(result) ? result : [result];
    const locations: RawDefinitionLocation[] = [];
    for (const item of items) {
      if (typeof item !== "object" || item === null) continue;
      const record = item as Record<string, unknown>;
      const targetUri =
        typeof record.targetUri === "string"
          ? record.targetUri
          : typeof record.uri === "string"
            ? record.uri
            : null;
      const range = (record.targetSelectionRange ?? record.targetRange ?? record.range) as
        | { start?: { line?: number; character?: number } }
        | undefined;
      if (!targetUri || !targetUri.startsWith("file://")) continue;
      const startLine = range?.start?.line;
      const startCharacter = range?.start?.character;
      if (typeof startLine !== "number" || typeof startCharacter !== "number") continue;
      locations.push({
        filePath: NodeURL.fileURLToPath(targetUri),
        line: startLine + 1,
        column: startCharacter + 1,
      });
    }
    return locations;
  }

  async references(
    filePath: string,
    line: number,
    column: number,
  ): Promise<RawDefinitionLocation[]> {
    this.lastUsedAt = Date.now();
    await this.#ready;
    await this.#ensureFileOpen(filePath);

    const uri = NodeURL.pathToFileURL(filePath).href;
    const result = await this.#sendRequest("textDocument/references", {
      textDocument: { uri },
      position: {
        line: Math.max(0, line - 1),
        character: Math.max(0, column - 1),
      },
      context: { includeDeclaration: false },
    });

    if (!Array.isArray(result)) return [];
    const locations: RawDefinitionLocation[] = [];
    for (const item of result) {
      if (typeof item !== "object" || item === null) continue;
      const record = item as Record<string, unknown>;
      const targetUri = typeof record.uri === "string" ? record.uri : null;
      const range = record.range as { start?: { line?: number; character?: number } } | undefined;
      if (!targetUri || !targetUri.startsWith("file://")) continue;
      const startLine = range?.start?.line;
      const startCharacter = range?.start?.character;
      if (typeof startLine !== "number" || typeof startCharacter !== "number") continue;
      locations.push({
        filePath: NodeURL.fileURLToPath(targetUri),
        line: startLine + 1,
        column: startCharacter + 1,
      });
    }
    return locations;
  }

  dispose() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.#rejectAll(new Error("LSP session disposed"));
    try {
      this.#process.kill();
    } catch {
      // ignore
    }
  }
}

async function readLinePreview(filePath: string, lineNumber: number): Promise<string | undefined> {
  try {
    const content = await NodeFSP.readFile(filePath, "utf8");
    const lines = content.split(/\r\n|\r|\n/);
    const line = lines[lineNumber - 1];
    return line !== undefined ? line.trim().slice(0, 160) : undefined;
  } catch {
    return undefined;
  }
}

export class LspManager {
  readonly #sessions = new Map<string, LspSession>();

  constructor() {
    const cleanup = () => this.disposeAll();
    process.once("exit", cleanup);
  }

  #scheduleIdleEviction(session: LspSession) {
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
    }
    session.idleTimer = setTimeout(() => {
      if (this.#sessions.get(session.key) === session) {
        this.#sessions.delete(session.key);
        session.dispose();
      }
    }, SERVER_IDLE_TIMEOUT_MS);
    session.idleTimer.unref?.();
  }

  #evictIfNeeded() {
    while (this.#sessions.size >= MAX_ACTIVE_SERVERS) {
      let oldest: LspSession | null = null;
      for (const session of this.#sessions.values()) {
        if (!oldest || session.lastUsedAt < oldest.lastUsedAt) {
          oldest = session;
        }
      }
      if (!oldest) break;
      this.#sessions.delete(oldest.key);
      oldest.dispose();
    }
  }

  #getOrCreateSession(
    language: SupportedLanguage,
    filePath: string,
    cwd: string,
  ): LspSession | null {
    if (language === "typescript") {
      const projectRoot = findTypeScriptProjectRoot(filePath, cwd);
      const key = `typescript:${projectRoot}`;
      const existing = this.#sessions.get(key);
      if (existing) {
        this.#scheduleIdleEviction(existing);
        return existing;
      }
      const tsServerPath = findTsServerScript(projectRoot);
      if (!tsServerPath) return null;
      this.#evictIfNeeded();
      const session = new TsServerSession(key, tsServerPath, projectRoot);
      this.#sessions.set(key, session);
      this.#scheduleIdleEviction(session);
      return session;
    }

    const projectRoot = findPythonProjectRoot(filePath, cwd);
    const key = `python:${projectRoot}`;
    const existing = this.#sessions.get(key);
    if (existing) {
      this.#scheduleIdleEviction(existing);
      return existing;
    }
    const pyright = findPyrightCommand();
    if (!pyright) return null;
    const pythonPath = findPythonExecutable(projectRoot, cwd);
    this.#evictIfNeeded();
    const session = new JsonRpcLspSession(
      key,
      pyright.command,
      pyright.args,
      projectRoot,
      "python",
      pythonPath,
    );
    this.#sessions.set(key, session);
    this.#scheduleIdleEviction(session);
    return session;
  }

  async resolveDefinition(input: LspDefinitionInput): Promise<LspDefinitionResult> {
    const targetFilePath = resolveTargetFilePath(input.cwd, input.relativePath);
    const language = detectLanguage(targetFilePath);
    if (!language) {
      return { locations: [] };
    }

    const session = this.#getOrCreateSession(language, targetFilePath, input.cwd);
    if (!session) {
      return { locations: [] };
    }

    let rawLocations: RawDefinitionLocation[];
    try {
      rawLocations = await session.definition(targetFilePath, input.line, input.column);
    } catch {
      // Evict broken session so the next attempt respawns cleanly.
      if (this.#sessions.get(session.key) === session) {
        this.#sessions.delete(session.key);
        session.dispose();
      }
      return { locations: [] };
    }

    const seen = new Set<string>();
    const deduped: RawDefinitionLocation[] = [];
    for (const location of rawLocations) {
      const dedupeKey = `${NodePath.resolve(location.filePath)}:${location.line}:${location.column}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      deduped.push(location);
    }

    // If multiple definitions include the clicked spot itself, prefer jumping elsewhere.
    const nonSelf = deduped.filter(
      (location) =>
        !(
          NodePath.resolve(location.filePath) === NodePath.resolve(targetFilePath) &&
          location.line === input.line
        ),
    );

    let kind: "definition" | "references" = "definition";
    let finalLocations = nonSelf.length > 0 ? nonSelf : deduped;

    // When clicking directly on a definition itself, fall back to finding its callers/references.
    if (nonSelf.length === 0 && deduped.length > 0) {
      try {
        const rawReferences = await session.references(targetFilePath, input.line, input.column);
        const refSeen = new Set<string>();
        const dedupedReferences: RawDefinitionLocation[] = [];
        for (const reference of rawReferences) {
          if (
            NodePath.resolve(reference.filePath) === NodePath.resolve(targetFilePath) &&
            reference.line === input.line
          ) {
            continue;
          }
          const refKey = `${NodePath.resolve(reference.filePath)}:${reference.line}:${reference.column}`;
          if (refSeen.has(refKey)) continue;
          refSeen.add(refKey);
          dedupedReferences.push(reference);
          if (dedupedReferences.length >= 50) break;
        }
        if (dedupedReferences.length > 0) {
          kind = "references";
          finalLocations = dedupedReferences;
        }
      } catch {
        // Keep the definition result if references lookup fails.
      }
    }

    const locations: LspDefinitionLocation[] = await Promise.all(
      finalLocations.map(async (location) => {
        const preview = await readLinePreview(location.filePath, location.line);
        return {
          filePath: formatResultFilePath(input.cwd, location.filePath),
          line: location.line,
          column: location.column,
          ...(preview !== undefined ? { preview } : {}),
        };
      }),
    );

    return { kind, locations };
  }

  definition(input: LspDefinitionInput): Effect.Effect<LspDefinitionResult> {
    return Effect.promise(() => this.resolveDefinition(input));
  }

  disposeAll() {
    for (const session of this.#sessions.values()) {
      session.dispose();
    }
    this.#sessions.clear();
  }
}

export const sharedLspManager = new LspManager();
