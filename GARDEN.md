# Garden (Personal T3 Code Fork)

Garden is a personal fork of `pingdotgg/t3code` (`feat/lsp-go-to-definition`) with:

- **LSP Go-to-Definition & References:** `Cmd+click` (TS/JS via `tsserver`, Python via Pyright) with Back/Forward navigation.
- **Docked Side Chat:** Highlight code in the file viewer → **Ask in side chat** (`Cmd+L`) opens a resizable bottom split with tabs.
- **Git Gutter Diff:** Bright 3px bars for uncommitted edits vs. `HEAD`, softer 2px bars for committed branch changes vs. `master`/`main`, and red triangles for deletions.
- **Code Folding:** Outline chevrons in the gutter + `Ctrl+1` / `Ctrl+2` / `Ctrl+0` / `Ctrl+[` / `Ctrl+]`.
- **Local File Trace History (`t3_file_trace_history`):** Standalone `~/.t3/userdata/trace-history.sqlite` (100 FIFO entries per thread, cleared on Settle/Delete).
- **Same-Repo Worktree Switch (`t3_worktree_attach`):** Guarded MCP tool to attach a thread to an existing git worktree of the same repo.
- **Garden Branding & Pixel Sprites:** `assets/garden-sprites/` and `apps/web/src/components/garden/GardenIcons.tsx`.

## Running locally on macOS (pre-packaging workaround)

To run Garden directly from a local checkout and pin it to the Dock without installing Rust/Cargo or packaging a standalone `.dmg`:

```bash
pnpm install --frozen-lockfile
pnpm build:desktop
./scripts/install-garden-mac-app.sh
```

`scripts/install-garden-mac-app.sh` compiles a native Mach-O launcher at `/Applications/Garden.app` with microphone entitlements and pins it to the Dock. For a full self-contained release `.dmg`, run `pnpm dist:desktop:dmg:arm64` instead (requires Rust/Cargo).

## Syncing with upstream

```bash
git fetch upstream
git merge upstream/main
pnpm install --frozen-lockfile && pnpm build:desktop
```

## Contributing guidelines (for humans & agents)

- **Keep `main` untouched:** Do all Garden work on `feat/lsp-go-to-definition` so `main` stays a clean mirror of `upstream/main`.
- **Keep upstream diffs tiny:** Put new features in standalone files (`apps/server/src/lsp/*`, `apps/web/src/components/garden/*`, `apps/web/src/components/files/use*.ts`, `SideChatDock.tsx`) and keep edits to existing T3 Code files to minimal hook points so weekly upstream merges stay conflict-free.
- **Never touch `statev2.sqlite` schema:** Store fork-only state in separate local files (like `trace-history.sqlite`) so you can safely switch back and forth with official `T3 Code.app`.
- **Avoid new npm dependencies:** Prefer Node built-ins (`node:sqlite`, `node:child_process`) and existing local binaries (`tsserver.js`, local Pyright) so `package.json` and `pnpm-lock.yaml` stay untouched.
- **Garden pixel-art style:** Flat square pixels only (`shapeRendering="crispEdges"`), zero gradients, zero soft shadows, 1px `#1F2421` outer outline, matching `GardenTomatoIcon` in `apps/web/src/components/garden/GardenIcons.tsx`.
- **Verify before pushing:** Run `pnpm fmt`, `pnpm exec effect-tsgo vp check`, relevant unit tests (`pnpm --filter t3 exec vp test run ...`), and `pnpm build:desktop`. Note that this repo enforces React Compiler + `oxlint` rules (no manual `useMemo`/`useCallback`, no array-index React keys, no custom non-Tailwind class names in `className`).
