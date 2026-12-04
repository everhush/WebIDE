# Contributing to WebIDE

WebIDE aims to make real Linux development environments accessible directly in a browser. The engine and editor must remain independent of the programming language, framework and application being run. Read the [development guide](docs/DEVELOPMENT.md) and [open issues](https://github.com/everhush/WebIDE/issues) before choosing work.

## Development and review

- Check linked issues and pull requests before beginning. Coordinate overlapping work instead of duplicating it. Keep unfinished PRs in draft and independent changes separate. Review feedback constructively and allow maintainers time to respond.
- Use the existing SDK, editor, Linux runtime and workspace interfaces. Prefer simple reusable changes over parallel implementations. Investigate blockers, document trade-offs and update relevant documentation.
- Use independently produced, versioned Nix environment artifacts and workspace configuration. Package selection, toolchain versions, dependencies and launch scripts belong to the selected environment. Validate manifests, integrity, signatures and trusted publishers. A new compatible environment should not require changes to SDK or editor source.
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

## License

Follow the [Apache 2.0 license](LICENSE) and retain applicable upstream notices and attribution. See the development guide for runtime and editor redistribution requirements.
