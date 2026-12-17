# Contributing to WebIDE

WebIDE aims to make real Linux development environments accessible directly in a browser. The engine and editor must remain independent of the programming language, framework and application being run. Read the [development guide](docs/DEVELOPMENT.md) and [open issues](https://github.com/everhush/WebIDE/issues) before choosing work.

## Development and review

- Check linked issues and pull requests before beginning. Coordinate overlapping work instead of duplicating it. Keep unfinished PRs in draft and independent changes separate. Review feedback constructively and allow maintainers time to respond.
- Use the existing SDK, editor, Linux runtime and workspace interfaces. Prefer simple reusable changes over parallel implementations. Investigate blockers, document trade-offs and update relevant documentation.
- Use independently produced, versioned Nix environment artifacts and workspace configuration. Package selection, toolchain versions, dependencies and launch scripts belong to the selected environment. Validate manifests, integrity, signatures and trusted publishers. A new compatible environment should not require changes to SDK or editor source.
- All added runtime and application support must execute inside the actual Linux VM using packages supplied by the configured Nix environment. Extend the generic guest environment, kernel or VM engine rather than adding parallel browser language engines. Pyodide, WebContainers, standalone browser WASM toolchains and remote execution are not substitutes for guest execution. QEMU-Wasm, browser UI JavaScript and software using WASM inside Linux remain valid. Demonstrate the real guest executable and process in acceptance evidence.
- Do not hardcode language lists, framework branches, application-specific loaders, fixed environment paths, fake readiness indicators or hidden fallback environments. Missing, invalid or incompatible configurations must fail explicitly with actionable diagnostics. Do not silently substitute Python or any other bundled environment.
- Separate generic engine/editor assets from selectable environment artifacts. Legitimate immutable caches, verified snapshots and prehydrated closures are allowed when selected by configuration and validated. Do not preload hardcoded workload assets or tailor timing/test paths to artificially improve results.
- Example data, fixtures and starter workspaces may exist only in explicitly labeled demos or isolated tests. They must not masquerade as real runtime results, influence production behavior or substitute for actual evaluation. Do not use mocked success, dummy output, fabricated test cases, skipped failures or fabricated measurements as acceptance evidence.
- Preserve browser isolation, offline defaults, origin and permission checks, credential privacy and upstream licensing. Do not expose secrets, private data or unauthorized network destinations. Explain unsupported behavior rather than claiming universal Linux support.
- Run relevant typechecks, unit tests, build checks and real-browser tests. Show real Linux commands, file operations, preview and recovery for the behavior you claim. Distinguish smoke tests and mocked unit tests from actual VM conformance.

## Evidence for pull requests

Every PR implementing a change must include the short showcase video required by its issue. For performance or UX improvements, provide comparable before/after video evidence. Link the exact commit or version, configuration, artifact identities, reproducible steps and test results. Reviewers must inspect the recording and linked evidence before approval. A screenshot, simulated result or claim alone is not enough.

For performance comparisons, report cold startup, warm startup, reload, first successful guest command and relevant editor/preview milestones separately. State browser, device, network, environment, cache state, sample count, p50/p90, transfer sizes and limitations. Compare the same workload and conditions. Treat an under-ten-second cold startup as an engineering target, not a claim or universal requirement.

## Independent verification

- The evaluated deployment must boot the actual submitted environment from its explicit configuration. Keep runtime, toolchain, package, workspace and asset selection configurable. Fail explicitly when configuration, assets or dependencies are missing or invalid.
- Hosted examples may include clearly identified starter data and an explicitly selected example environment. Use the real engine, not a fallback for a different configuration. Isolated test fixtures may exercise narrow units, but never replace real browser acceptance. Configured, integrity-checked immutable assets and honest cache optimizations are legitimate when measured and disclosed.
- For deployment changes, include evidence of fresh startup, the selected environment configuration, real guest commands and each claimed outcome. Link the exact source revision, manifest, artifact digests, test commands, reports and known failures.
- When providing a deployment for review, tie it to the submitted revision and supply safe, independently reproducible access instructions. Reviewers must be able to select compatible environments, reproduce the claimed workflow and observe genuine failures for invalid input.

## License

Follow the [Apache 2.0 license](LICENSE) and retain applicable upstream notices and attribution. See the development guide for runtime and editor redistribution requirements.
