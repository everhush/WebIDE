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

## GSoC 2027 prototype

Choose a coherent working prototype addressing any meaningful subset of the [WebIDE issues](https://github.com/everhush/WebIDE/issues) within the project's vision. Explain the chosen scope, motivation and remaining work. The existing Python showcase is a baseline, not a required runtime or a completed solution to every issue.

Submit one consolidated prototype to [prototype-gsoc-2027](https://github.com/everhush/WebIDE/tree/prototype-gsoc-2027/PROTOTYPE), inside `PROTOTYPE/<your GitHub username>/`, with a PR title beginning `[PROTOTYPE]`. Include reproducible setup and test steps, source, exact environment configuration, a full prototype showcase video and a working deployed URL for independent reviewer testing. Keep the deployed build tied to the submitted revision and provide safe access instructions. No paid resources are required. Discuss accessible alternatives with mentors if a suitable free deployment is unavailable.

Read the [community rules](https://discord.com/channels/1576086775686893618/1576086775686893620) and [submission instructions](https://discord.com/channels/1576086775686893618/1577000795696799784). GSoC participation is prospective and subject to official acceptance, eligibility and rules. A prototype is application evidence, not a substitute for work during the approved program period. Agree on meaningful remaining scope with mentors. A merged prototype or prior work does not guarantee acceptance.

## Prototype integrity and independent verification

- The evaluated deployment must boot the actual submitted environment from its explicit configuration. Keep runtime, toolchain, package, workspace and asset selection configurable. Never embed a fixed workload, hardcoded dependency closure, hidden fallback, dummy runtime or artificial readiness result in the evaluated path. Fail explicitly when configuration, assets or dependencies are missing or invalid.
- The hosted example may include clearly identified starter data and an explicitly selected example environment. It must use the real engine and cannot be used as a fallback for a different configuration. Isolated test fixtures may exercise narrow units, but never replace real browser acceptance. Configured, integrity-checked immutable assets and honest cache optimizations are legitimate when measured and disclosed.
- Show the complete working prototype in one continuous or clearly segmented showcase video. Include fresh startup, the selected environment configuration, real guest commands and each claimed issue outcome. Supply the individual issue-required videos as well, including comparable before/after measurements for performance claims. Link exact source revision, manifest and artifact digests, test commands, reports and known failures.
- Provide a reachable deployment of your submitted prototype, not just the existing project demo. Reviewers must be able to select a compatible environment, reproduce the claimed workflow and observe genuine failure when invalid input is supplied. Never expose secrets or grant unsafe access. If a suitable free deployment is inaccessible, agree on equivalent independently testable access with mentors before submission.
- Choose any meaningful subset of open issues within the project vision. Complete as much useful work as feasible without an artificial ceiling. Prior work is application evidence only. If selected, agree on a meaningful remaining project that fits the official program period and approved hours. No submission, early completion or number of issues guarantees selection.

## License

Follow the [Apache 2.0 license](LICENSE) and retain applicable upstream notices and attribution. See the development guide for runtime and editor redistribution requirements.
