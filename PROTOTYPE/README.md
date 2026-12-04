# WebIDE prototype submissions

This branch is for independent working prototypes based on the [WebIDE vision and issues](https://github.com/everhush/WebIDE/issues). The main development branch is `master`. Choose any meaningful scope within the project vision. You do not need to implement every issue to apply.

## Submit your prototype

1. Create `PROTOTYPE/<your GitHub username>/` in your fork of this branch. Keep your source and documentation inside your own directory.
2. Open one consolidated PR against `prototype-gsoc-2027` with a title beginning `[PROTOTYPE]`. Keep unfinished work in draft. Do not modify another submission.
3. Include a README with the chosen issues, user benefit, exact revision, environment manifest, dependency and artifact versions, integrity metadata, reproducible setup and test steps, results and limitations.
4. Link a full prototype showcase video and the issue-specific evidence recordings. Performance work needs comparable before/after evidence. Show real browser execution and actual guest output.
5. Provide the live deployed URL of your submitted build for independent testing, with safe access instructions. Use eligible free resources or agree on equivalent accessible testing with mentors.

## Configuration and evidence

Boot the real Linux environment from explicit configuration. Keep the SDK and editor independent of the language, runtime and framework. No hidden fallback environment, dummy data or hardcoded workload assets in the evaluated path. Missing or invalid configuration must fail clearly. The existing hosted demo is an explicitly selected example, not a substitute for your prototype. Isolated test fixtures are allowed but cannot stand in for genuine runtime acceptance. Report legitimate cache/prehydration methods and cold versus warm results honestly.

Read the [contribution and evidence requirements](https://github.com/everhush/WebIDE/blob/master/CONTRIBUTING.md), [community rules](https://discord.com/channels/1576086775686893618/1576086775686893620) and [submission instructions](https://discord.com/channels/1576086775686893618/1577000795696799784). Early work is valuable, but does not guarantee selection or substitute for an eligible GSoC project. Participation remains subject to organization acceptance and official program rules.
