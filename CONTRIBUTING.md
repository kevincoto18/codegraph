# Contributing to CodeGraph Map

Thanks for your interest! Issues and pull requests are welcome at
<https://github.com/kevincoto18/codegraph>.

## Development requirements

- **VS Code** 1.95 or newer
- **Node.js** 20+ (22 recommended) and npm

## Running from source

```bash
npm install
npm run build
```

Then press **F5** in VS Code and pick a launch configuration:

| Configuration                     | Opens                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------- |
| **Run CodeGraph**                 | The Extension Development Host with the last folder you used there               |
| **Run CodeGraph on demo project** | The Extension Development Host on [`samples/demo-project`](samples/demo-project) |

Both configurations build first and start the host with `--disable-extensions`,
so only CodeGraph is loaded. In the new window run **`CodeGraph: Open Graph`**
from the Command Palette (`Ctrl+Shift+P`).

## Common commands

The [`justfile`](justfile) groups the npm scripts (install
[just](https://github.com/casey/just) once, e.g. `winget install Casey.Just`).
Run `just` to list the recipes:

| Command                 | Does                                          |
| ----------------------- | --------------------------------------------- |
| `just build`            | Build the extension and the webview           |
| `just check`            | Lint, format check, type-check and unit tests |
| `just test`             | Unit tests                                    |
| `just test integration` | Integration tests in a real VS Code window    |
| `just test full`        | Both                                          |
| `just package`          | Build the `.vsix`                             |
| `just eval typescript`  | Measure graph quality on a showcase sample    |
| `just eval-all`         | Measure every showcase sample                 |
| `just release 0.2.0`    | Set the version for a release                 |

## Quality bar

- English code, TSDoc on every function, strict TypeScript.
- `npm run typecheck`, `npm run lint` (zero warnings), `npm run format:check`
  and `npm test` must pass; CI runs them on pull requests from `dev` into `main`,
  plus the integration tests.
- A pre-commit hook (Husky + lint-staged, installed by `npm install`) lints
  and formats the staged files, then runs `npm run typecheck` and `npm test`.
  Integration tests run in CI, on pull requests from `dev` into `main`.
- Keep pure modules free of `vscode` imports so they stay unit-testable.

## Architecture

```mermaid
flowchart LR
  subgraph Host["Extension host (Node)"]
    direction TB
    CMD["CodeGraph: Open Graph"] --> CTRL[CodeGraphController]
    CTRL --> SVC[GraphService]
    SYNC[WorkspaceSync<br/>save · watcher · debounce] --> SVC
    SVC --> CACHE[AnalysisCache<br/>SHA-256]
    CACHE --> PARSER[parser<br/>TS Compiler API]
    CACHE --> STORE[(cache file<br/>v8 serialized)]
    SVC --> LINKER[incremental linker<br/>+ resolver → GraphPatch]
    CTRL --> PANEL[CodeGraphPanel<br/>CSP + nonce]
  end
  subgraph Webview["Webview (React)"]
    direction TB
    CHANNEL[useGraphChannel<br/>reducer + applyPatch] --> VIEW[GraphView<br/>collapse · search · layout]
    VIEW --> FLOW[React Flow + layered layout]
  end
  PANEL <-- "postMessage<br/>ready · graph/init (compact, chunked) · graph/patch · status · navigate · refresh" --> CHANNEL
```

### Project layout

```
src/
├─ shared/        Environment-agnostic contract: graph model, ids, message protocol + guards
├─ extension/     VS Code host
│  ├─ analyzer/   Pure analysis: language registry, one language/parser pair per language, symbol table (namespaces, types), linker, incremental linker, diff
│  ├─ cache.ts, cacheStore.ts, exclusions.ts, graphService.ts, changeScheduler.ts   Pure orchestration (unit-tested)
│  ├─ analysis.ts Entry of the analyzer bundle (`dist/analysis.js`), loaded on first use
│  └─ controller.ts, panel.ts, workspaceSync.ts, workspaceReader.ts, navigation.ts   VS Code adapters
└─ webview/       React app: channel, flow conversion, collapse, search, layout, patches, components
samples/demo-project/   Mixed TS/JS project covering every supported construct
```

Pure modules never import `vscode`; VS Code access goes through thin adapters
(`WorkspaceReader` port, `WorkspaceSync`, `CodeGraphPanel`), which keeps the
analysis and the webview logic unit-testable.

### Data model

Defined in [`src/shared/types.ts`](src/shared/types.ts): `GraphNode`
(`file` | `function`, with `filePath` and 1-based `line`), `GraphEdge`
(`import` | `call`), `GraphSnapshot` and `GraphPatch`. Ids are stable and never
contain line numbers (`src/a.ts`, `src/a.ts#Class.method`), so editing code
above a function does not recreate its node. Full graphs travel to the webview
in a compact wire format ([`src/shared/wire.ts`](src/shared/wire.ts)): file
paths are sent once, ids are derived and edges are node indexes, split into
chunks.

### Performance design

- **Instant activation**: the analyzer and the TypeScript compiler it embeds
  live in a separate bundle loaded the first time a graph is opened.
- **Warm starts**: the parse cache is saved in the workspace storage (V8
  serialization) and reused when files keep their modification time and size.
- **Cheap saves**: queued changes are applied as one batch, and only the
  changed files, the files whose imports may now resolve differently and the
  importers of changed files are re-linked.
- **Instant reopen**: the last graph is saved too and shown immediately; the
  rescan then sends only what changed.
- **Parallel parsing**: large scans (3,000+ files) parse on worker threads
  (`dist/parseWorker.js`) as well as the main thread.
- **Large canvases**: the canvas mounts at its final zoom, skips edges while
  zoomed out on very large graphs, and **Expand all** stops at 15,000 nodes.

## Scripts

| Script                                      | Purpose                                                                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`                             | Bundle the extension and analyzer (esbuild) and the webview (Vite)                                                                                                |
| `npm run watch:extension` / `watch:webview` | Rebuild on change                                                                                                                                                 |
| `npm test` / `npm run test:watch`           | Unit and integration tests (Vitest)                                                                                                                               |
| `npm run test:integration`                  | Tests inside a real VS Code window (`@vscode/test-cli`): commands, panel, Show Connections, live updates, multi-root. Downloads VS Code once into `.vscode-test/` |
| `npm run typecheck`                         | Type-check host and webview projects                                                                                                                              |
| `npm run lint`                              | ESLint (strict type-checked, TSDoc required), zero warnings                                                                                                       |
| `npm run format` / `format:check`           | Prettier                                                                                                                                                          |

## Testing

`npm test` runs ~700 tests: parser, resolver, linker (incremental linking is
checked against a full relink on random workspaces), diff, cache and its
persistence, exclusions, wire format, graph service (in-memory workspace), change scheduler, webview HTML/CSP, and every
pure webview module (flow conversion, collapse, search, layout, patches).
`src/extension/demoProject.test.ts` analyzes `samples/demo-project` end to end
and asserts the complete expected graph (`pythonDemo.test.ts` and
`languageDemos.test.ts` do the same for the Python, Java, C# and Go samples).
`scripts/graphQuality.test.ts` compares the graph of each `samples/*-showcase`
with its `expected.json` (hand-checked ground truth): no wrong function,
import or call, and recall never below the current level. `just eval-all`
writes the full reports (recall per call category, every missing connection)
to `bench/results`.

`npm run test:integration` runs `src/test/integration` inside a real VS Code
window, twice: on `samples/demo-project` (commands, the graph panel, Show
Connections opening beside the editor, a created and deleted file updating
the graph) and on a multi-root workspace with the Python and Go samples.

## Troubleshooting development

| Symptom                                                          | Fix                                                                                                                                       |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The Extension Development Host window closes right after opening | Another extension interfered. The launch configurations already pass `--disable-extensions`; also close any stale development host window |
| Slow `npm install` on OneDrive                                   | Exclude `node_modules` from OneDrive sync                                                                                                 |

## Releasing

Releases are automated through pull requests from `dev` into `main`:

1. Start the PR title with one of the supported prefixes (optional `(scope)` is allowed):
   - `major:` — major feature (`0.X.0`, resets patch to `0`)
   - `minor:` or `fix:` — minor feature or fix (`0.0.X`)
   - `breaking:` — breaking release (`X.0.0`)
   - `chore:`, `docs:`, `ci:`, or `skip:` — no version bump
2. CI computes the target version from `main`, updates `package.json` and `package-lock.json` on `dev`, and runs all checks against the bumped commit.
3. Merging to `main` automatically tags `v<version>` (if not already tagged), packages the `.vsix` once and, in separate jobs, publishes it to the VS Code Marketplace with Trusted Publishing (no token stored), publishes it to [Open VSX](https://open-vsx.org/) (used by Cursor, Windsurf, Antigravity and VSCodium) with the `OVSX_PAT` repository secret, and creates a GitHub release with the `.vsix` attached. A failing job can be re-run alone; **Actions → Publish → Run workflow** on `main` publishes the current version wherever it is still missing.
4. Update [`CHANGELOG.md`](CHANGELOG.md) manually when preparing release notes. For a local check, `npm run package` builds `codegraph-map-<version>.vsix`.

## Roadmap

- **ELK layout** (`elkjs`): native compound graphs and orthogonal edge routing
- Resolve **`paths` aliases** (`@/utils`) and types from `node_modules`
- Java, C# and Go: receiver types across files and calls to implementations
- Execution **simulation** on top of the current model (`nodes`, `edges`, `filePath`, `line`)
