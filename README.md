# WebIDE

An experimental embeddable browser Linux workspace: TryNix/QEMU-Wasm, a typed execution API, Code-OSS Web integration and a standalone playground.

## Development

Node 22.18+ is required.

```sh
npm install
npm run typecheck
npm run build
npm test
# Restore the matching immutable guest image, firmware, and browser dependencies.
nix build 'github:fzakaria/trynix/50ce116d230282f66976c183e952970096312525#site' --accept-flake-config --out-link .data/trynix-site
node scripts/stage-upstream.mjs .data/trynix-site .data/pinned-runtime
WEBIDE_ASSET_DIR=.data/pinned-runtime npm run build:runtime
node scripts/serve.mjs dist/runtime 3001
# separate terminal
npm run dev
```

Open http://127.0.0.1:3000. The sample pins a signed Nix Python closure. The showcase uses a fixed, signed starter environment; SDK consumers can supply other immutable manifests. Real VM readiness is confirmed by a shell command; no simulated execution is used.

## Embedding

```ts
import { TryNixEnvironment, CodeOssEditor, type EnvironmentArtifact } from '@imxade/webide';

async function start(container: HTMLElement, artifact: EnvironmentArtifact, runtimeOrigin: string) {
  const session = await new TryNixEnvironment(container, runtimeOrigin).start(artifact);
  await session.fs.write('hello.txt', 'Hello Linux');
  console.log(await session.exec('cat hello.txt'));
  return session; // caller must dispose when finished
}
```

The host owns lifecycle and project inputs. The runtime exposes filesystem, exec, spawn/stop, terminal, HTTP preview, reset and dispose. The CodeOssEditor adapter accepts and returns workspace file snapshots; the host coordinates synchronization.

Build the SDK with `npm run build:sdk`; `npm pack` produces a package tarball that excludes large runtime/editor assets. The SDK is not yet published to npm.

## Runtime and editor assets

The runtime builder verifies every pinned upstream asset before applying compatibility patches. The live upstream site can drift from a historical migration snapshot. CI builds the exact upstream Nix revision and checks every staged file against the original pins. If an upstream URL changes, use `WEBIDE_ASSET_DIR` containing the exact pinned files, not a different version. The upstream source and engine revision are in runtime/engine-pins.json. Do not bypass hashes.

The manual Code-OSS source build and acceptance workflow attempts an independent upstream build at the pinned 1.138.0 source revision, then stages and exercises it; it is experimental until the workflow passes. For Code-OSS, supply an independently obtained trusted compatible Web 1.138.0 archive and its SHA-256 using `CODE_OSS_ARCHIVE` and `CODE_OSS_SHA256`, then run `npm run build`. Without the archive the demo shows an explicit missing-assets message; there is no substitute editor. The archive must include upstream license notices. Do not redistribute upstream binaries until their licensing/source obligations have been reviewed.

## Deployment

Create two independent Vercel projects from this repository. Use the provided build command in both. For the runtime project set WEBIDE_DEPLOY_TARGET=runtime and WEBIDE_APP_ORIGINS to a comma-separated list of exact HTTPS playground origins. For the playground project set WEBIDE_DEPLOY_TARGET=playground and WEBIDE_RUNTIME_ORIGIN to the exact runtime HTTPS origin. The Build Output API configuration generates cross-origin isolation and CORS headers and delegates isolation to that runtime origin only. Both projects require public static assets (disable deployment authentication for the intended public URLs). Do not host untrusted previews on the app origin. Real deployment verification is required.

The playground and runtime are static; no application credentials or external execution service are required. Code-OSS requires trusted same-origin assets; its browser-local storage should not contain secrets. Guest networking is offline by default. Review the runtime/preview security boundary before public deployment.

## Validation

`npm run test:e2e` runs the browser shell smoke tests. `WEBIDE_REAL_RUNTIME=1 npm run test:e2e` requires built runtime assets and checks a real Linux command and file round-trip; native workbench acceptance requires the upstream archive. CI separates SDK/package tests from real VM acceptance, with recordings, traces and readiness receipts. Code-OSS checks require the archive to be supplied. A passing smoke test alone does not establish VM or editor support.

The project is prerelease and not production-ready until real-runtime and Code-OSS acceptance pass. Runtime/framework expansion is tracked separately.

### Manifest integrity and editor limits
Use `createEnvironmentArtifact(manifest, starter, manifestUrl)` to create a validated descriptor with the SDK's normalized manifest SHA-256. Both the SDK and runtime reject a mismatch. The URL is provenance metadata; it is not fetched by the runtime. Cache origins must be HTTPS, and signatures are verified before hydration. A manifest hash proves consistency, not trust in the manifest publisher.

The Code-OSS bridge uses a random workspace directory in origin-local IndexedDB for each editor, so file synchronization is scoped to that directory. Files may remain in browser storage after disposal; concurrent-editor behavior still requires physical acceptance. Never load secrets into the workspace. Refresh replaces the editor snapshot, and save explicitly writes text back to the guest. Guest preview documents receive an opaque sandbox even when navigated directly.

### Accepted staging deployment
The full Code-OSS workflow publishes `verified-deploy-inputs` only after real-browser acceptance succeeds. The manual `Deploy accepted workspace to Vercel staging` workflow verifies that the selected run passed for the exact commit, downloads its verified inputs, and builds both static origins. It deploys only previews, not production. Configure the repo variables `WEBIDE_APP_ORIGIN`, `WEBIDE_RUNTIME_ORIGIN` (exact stable preview HTTPS origins) and a protected `webide-staging` environment with `VERCEL_ORG_ID`, `VERCEL_RUNTIME_PROJECT_ID`, `VERCEL_PLAYGROUND_PROJECT_ID`, a reviewed exact `VERCEL_CLI_VERSION`, and `VERCEL_TOKEN` as an environment secret. Configure the preview aliases to match the two exact origins; do not remove deployment protection until the isolation and real-browser acceptance tests have been reviewed. The same build outputs may also be deployed manually with the Vercel CLI. After deploying, run the real browser flow against the hosted URLs and attach the showcase video before approval.

### Showcase
The public demo is the upstream Code-OSS workbench, not a custom dashboard. It automatically starts the pinned browser Linux VM and exposes its text workspace through a native VS Code filesystem provider. The Explorer, integrated Linux pseudoterminal, editor, status bar and command palette are Code-OSS UI. Save with Ctrl+S, then run `python3 main.py` in the Linux terminal. Use **Linux: Open Port** for an existing guest HTTP server, **Linux: Refresh Files** for external edits, and **Linux: Reset Workspace** to discard changes. The extension supports a single interactive terminal and UTF-8 text files; binary editing, multiple independent shells, and broader toolchains are outside this initial scope. The workbench will not substitute a fake editor when assets are absent. No Next.js or server is needed for this static showcase.

The trusted QEMU host requires a separate origin and an origin-checked MessageChannel; the sandbox permits same-origin only on that separate runtime host so Chromium can provide SharedArrayBuffer. Guest-generated previews retain an opaque CSP sandbox and never receive the command channel. Do not share the runtime origin with application credentials or untrusted hosted content. The Code-OSS workflow uses the upstream non-mangling build tasks for the initial showcase because the pinned upstream private-field mangler fails. Minification is not a release criterion for this baseline.
