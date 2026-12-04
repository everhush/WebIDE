# WebIDE: GSoC 2027 prototype submissions

This branch is for independent applicant prototypes. The [main project](https://github.com/everhush/WebIDE) contains the existing SDK and browser IDE.

## Choose your prototype

Choose a meaningful, working prototype of your own within the WebIDE vision and [repository issues](https://github.com/everhush/WebIDE/issues). Explain the user problem, the scope you selected and why it matters. You do not need to implement every issue before applying. Use the [contribution and evidence requirements](https://github.com/everhush/WebIDE/blob/master/CONTRIBUTING.md).

## Submit

1. Fork this repository and start from `prototype-gsoc-2027`.
2. Create `PROTOTYPE/<your GitHub username>/` using your actual GitHub login. Leave the example placeholder and all other submissions unchanged.
3. Include your implementation, README, reproducible build and test commands, the exact configuration and pinned Nix environment artifacts, a video demonstrating the whole working prototype, and a live deployed URL that reviewers can actually use. Include clear test access instructions and any measured limitations. Discuss accessible free alternatives with mentors if hosting capacity is unavailable. Never commit secrets.
4. Demonstrate real guest execution. Select environments through configuration, not hardcoded runtime or language branches. Do not substitute bundled demo data, assets, mock responses, fabricated tests or hidden fallbacks for the selected environment or measured results.
5. Submit one consolidated pull request to `prototype-gsoc-2027` with the title beginning `[PROTOTYPE]`. Work only in your own directory. Do not edit shared files, workflows or other submissions.

Read the [official community rules](https://discord.com/channels/1576086775686893618/1576086775686893620) and [submission instructions](https://discord.com/channels/1576086775686893618/1577000795696799784). Early prototypes are application evidence, not GSoC evaluation work. Participation is subject to official acceptance, eligibility and the applicable program rules. A merged submission does not guarantee selection.

This branch contains no project CI workflows. It is not the production development branch.
