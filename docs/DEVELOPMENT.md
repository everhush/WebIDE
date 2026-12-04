# Development and deployment guide

This guide is for building WebIDE locally, embedding its SDK and deploying the static playground and Linux runtime. For everyday use, start with the [live demo and README](../README.md).

## Requirements

Node.js 22.18 or newer, npm, a recent Chromium-based browser and Nix if rebuilding the pinned runtime assets. A full Code-OSS build also requires the upstream build toolchain. The GitHub Actions workflows describe the pinned versions and prerequisites.

## Build and run the full showcase locally

```sh
npm install
npm run typecheck
npm test
nix build 'github:fzakaria/trynix/50ce116d230282f66976c183e952970096312525#site' --accept-flake-config --out-link .data/trynix-site
node scripts/stage-upstream.mjs .data/trynix-site .data/pinned-runtime
WEBIDE_ASSET_DIR=.data/pinned-runtime npm run build:runtime
```

Obtain the trusted Code-OSS Web 1.138.0 archive from the [passing source build](https://github.com/imxade/WebIDE/actions/runs/47261328593/artifacts/15807300623), or reproduce it using [.github/workflows/code-oss.yml](../.github/workflows/code-oss.yml). Extract the GitHub artifact ZIP to obtain `code-oss.tgz`. Verify the expected archive SHA-256 from the workflow before staging. The reused archive has SHA-256 `a1256dc1c62218ec1349ded148ed14f7ce5ac56ac4ac50c5fe11f9053cbd0f97`.

```sh
export CODE_OSS_ARCHIVE=/absolute/path/to/code-oss.tgz
export CODE_OSS_SHA256=a1256dc1c62218ec1349ded148ed14f7ce5ac56ac4ac50c5fe11f9053cbd0f97
WEBIDE_REQUIRE_CODE_OSS=1 npm run build
node scripts/serve.mjs dist/runtime 3001
```

In another terminal run `npm run dev` and open http://127.0.0.1:3000. Do not substitute a different runtime asset for one whose integrity check fails. The exact upstream pins are in [runtime/engine-pins.json](../runtime/engine-pins.json). Without the editor archive, the playground displays a missing-assets message rather than a simulated editor.

## Embed the SDK

The npm package is not yet published. Build it with `npm run build:sdk`, then use `npm pack` to create a tarball for a separate consumer. Large runtime and editor assets are deployed separately.

```ts
import { TryNixEnvironment, type EnvironmentArtifact } from '@imxade/webide'

async function start(container: HTMLElement, artifact: EnvironmentArtifact, runtimeOrigin: string) {
  const session = await new TryNixEnvironment(container, runtimeOrigin).start(artifact)
  await session.fs.write('hello.txt', 'Hello Linux')
  console.log(await session.exec('cat hello.txt'))
  return session
}
```

The host owns the environment and lifecycle. Dispose the session when finished. The runtime exposes filesystem operations, exec, spawn and stop, terminal subscriptions, port previews, reset and disposal. Use `createEnvironmentArtifact(manifest, starter, manifestUrl)` for a descriptor with a normalized manifest SHA-256. The manifest URL is provenance metadata and is not fetched by the runtime. Cache origins must be HTTPS and signatures must verify before hydration. A consistent manifest hash is not proof of publisher trust.

The optional `CodeOssEditor` adapter handles text-file snapshots through a same-origin Code-OSS iframe and IndexedDB. The public showcase instead uses the native top-level Code-OSS workbench with a guest filesystem provider and integrated pseudoterminal. Browser storage may retain data. Never load secrets into the workspace.

## Validation

```sh
npx playwright install chromium
npm run test:e2e
WEBIDE_REAL_RUNTIME=1 npm run test:e2e
```

The full real workbench test requires the editor archive environment variables and built runtime. The runtime-only test runs when the editor archive is absent. The smoke test alone does not establish real VM or editor support. See the [final passing workflow](https://github.com/imxade/WebIDE/actions/runs/47261328593) for videos, traces, screenshots and acceptance timing. CI uses upstream non-mangling build tasks because the pinned upstream private-field mangler failed. The source build applies explicit type annotations to three upstream test-only initializers. Retain upstream license notices and review redistribution obligations.

## Deploy two static origins

Create separate Vercel projects for the playground and runtime. The Build Output API generates cross-origin isolation and CORS headers and delegates isolation to the exact runtime origin. Both projects need their assets publicly accessible to the browser for the intended public showcase. Never host untrusted previews or application credentials on the playground origin.

For the runtime set `WEBIDE_DEPLOY_TARGET=runtime`, `WEBIDE_ASSET_DIR` to the verified pinned runtime asset directory, and `WEBIDE_APP_ORIGINS` to the exact allowed playground HTTPS origin or comma-separated origins. For the playground set `WEBIDE_DEPLOY_TARGET=playground`, `WEBIDE_RUNTIME_ORIGIN` to the runtime HTTPS origin, `CODE_OSS_ARCHIVE`, `CODE_OSS_SHA256` and `WEBIDE_REQUIRE_CODE_OSS=1`. Run `npm run build:vercel` for each.

The manual [staging deployment workflow](../.github/workflows/deploy-staging.yml) accepts only a successful full acceptance run for the exact commit. It downloads verified deployment inputs and builds both static origins. Configure repository variables `WEBIDE_APP_ORIGIN`, `WEBIDE_RUNTIME_ORIGIN`, `VERCEL_ORG_ID`, `VERCEL_RUNTIME_PROJECT_ID`, `VERCEL_PLAYGROUND_PROJECT_ID` and an exact reviewed `VERCEL_CLI_VERSION`. Store a scoped `VERCEL_TOKEN` as a secret in the protected `webide-staging` environment. Automatic deployment credentials still require administrator configuration. The current showcase is a manually deployed staging build, not a production promotion.

## Isolation and limits

The trusted QEMU host requires a separate origin with a source- and origin-checked MessageChannel. The sandbox allows scripts and same-origin only on that separate runtime host to enable SharedArrayBuffer. Guest-generated previews retain an opaque CSP sandbox and never receive the command channel. Guest networking is offline by default. Browser-side cache downloads and static hosting still require internet access. Do not share the runtime origin with credentials or untrusted content. Review this security boundary before deploying a public instance.
