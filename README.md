# WebIDE: Browser IDE with a real Linux environment

**Run Linux, write code and preview web applications directly in your browser.** WebIDE is a browser-based development environment built with Code-OSS (the foundation of Visual Studio Code), WebAssembly and a real x86-64 Linux virtual machine. No desktop installation, remote development machine or cloud execution server is required.

[**Try WebIDE in your browser**](https://webide-linux.vercel.app) · [Watch the showcase and view test evidence](https://github.com/everhush/WebIDE/actions/runs/47261328593/artifacts/15806269968) · [Report an issue](https://github.com/everhush/WebIDE/issues)

![WebIDE running Python inside an integrated Linux terminal in the browser while Chrome DevTools is set to Offline](docs/images/offline-linux.webp)

*Actual WebIDE session with the browser network set to Offline after Linux has started. Python runs inside the browser, not on a remote server.*

## Who is WebIDE for?

- Students and educators who need a browser-based coding environment for Linux exercises and programming lessons.
- Developers working on small Python programs, shell scripts or web application prototypes without a remote development server.
- Documentation and learning platform authors who want to embed a Linux playground in their own web application using the SDK.

The current showcase verifies Python and basic Linux workflows. Other programming environments require compatible Nix artifacts and validation.

## Why WebIDE instead of vscode.dev?

The standalone [VS Code for the Web](https://code.visualstudio.com/docs/remote/vscode-web) experience is excellent for browsing and editing code. For a general-purpose execution environment and terminal, it normally needs a connection to another machine or a desktop or cloud development environment.

WebIDE brings that Linux execution environment into the browser itself. It uses [TryNix](https://github.com/fzakaria/trynix) and QEMU compiled to WebAssembly to boot a real Linux guest on your own device, alongside the familiar Code-OSS interface.

| Capability | Standalone vscode.dev | WebIDE |
| --- | --- | --- |
| VS Code-style browser editor | Yes | Yes, native Code-OSS |
| General-purpose Linux VM in the browser | No | Yes |
| Linux shell without a remote machine | No | Yes |
| Run native Linux Python | Needs an execution environment or a separate browser runtime | Included in the starter environment |
| Serve and preview pages from a guest Linux HTTP server | Needs a suitable runtime | Included |
| Continue running loaded Linux programs offline | No built-in Linux guest | Yes, once the necessary assets are loaded |

This comparison is about the standalone web editor, not VS Code Desktop, Codespaces or Remote Tunnels. WebIDE is not a replacement for every desktop VS Code feature.

## What can you do?

- Write and edit code with the native Code-OSS Explorer, syntax highlighting, editor tabs and command palette.
- Run Python and Linux shell commands in the integrated terminal.
- Create, edit, rename and delete text files in the guest workspace.
- Start an HTTP server inside Linux and preview its pages in another browser tab.
- Continue local execution after disconnecting from the internet, once the environment is ready.
- Use the reusable TypeScript SDK to embed browser-local Linux in your own application.

![Native Code-OSS editor with Python source and successful Linux terminal execution captured by Playwright CI](docs/images/code-oss-linux-terminal.png)

## Get started

1. Open the [live WebIDE showcase](https://webide-linux.vercel.app) in a recent desktop Chromium-based browser such as Chrome or Edge.
2. Wait until the status bar says **Linux ready**. The first launch downloads the editor, VM and Python environment, so startup depends on your network and device.
3. Open `main.py` in the Explorer. Change its contents to:

```python
print("Hello from my browser Linux VM!")
```

4. Save with **Ctrl+S** (or **Cmd+S** on Mac). In the integrated Linux terminal, run:

```sh
python3 main.py
uname -a
ls
```

The output comes from the running Linux guest. Your editor and terminal work with the same guest files.

## Run and preview a web application

You can serve the starter `index.html` or edit it to build a small website. From the integrated terminal, start a real Python HTTP server:

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

Keep the server running. Open the Command Palette with **Ctrl+Shift+P** (or **Cmd+Shift+P** on Mac), choose **Linux: Open Port**, enter `3000` and confirm **Open** if prompted.

WebIDE opens the guest website in a **new browser tab** through its local HTTP preview bridge. Keep the IDE tab open while using the preview. The server runs inside your browser's Linux VM, not on Vercel. Edit and save `index.html`, then refresh the preview to see your changes. Press **Ctrl+C** in the terminal to stop the server.

![Website served by the Python HTTP server inside WebIDE Linux and rendered in a separate browser tab during CI](docs/images/linux-http-preview.png)

An embedded preview panel is not part of the current showcase. The separate-tab workflow is tested end to end.

## Useful commands

| Command Palette action | What it does |
| --- | --- |
| Linux: Open Terminal | Show the integrated Linux shell |
| Linux: Open Port | Open a running guest HTTP server |
| Linux: Refresh Files | Refresh the Explorer after shell-side edits |
| Linux: Reset Workspace | Restart Linux and restore starter files |

## How it works

The Code-OSS web editor communicates with a browser-local Linux VM powered by TryNix and QEMU-Wasm. The editor's filesystem provider reads and writes guest files, the integrated terminal connects to the guest shell, and a browser-side HTTP bridge exposes guest ports to sandboxed preview pages. Vercel hosts static application and runtime assets. It does not execute your programs.

An internet connection is needed for initial asset and environment downloads. An already-running VM can execute loaded programs offline. Offline reloads and first-time offline startup are not guaranteed.

## Configure your own Linux environment with Nix

WebIDE is designed around configurable Nix environments, not a fixed list of supported programming languages. The Python environment in the live demo is just a starter example.

An application embedding WebIDE can supply an independently built, versioned Nix environment artifact containing the selected packages, toolchain versions and dependency closures. The same Linux engine, editor, terminal and preview APIs should work with that environment without adding language-specific runtime logic to the IDE.

**All additional runtime support must run inside the actual Linux VM.** Packages such as Node.js, Bash, GCC, Rust and Erlang/OTP should be provided as native Linux executables through the configured Nix environment. WebIDE should improve its generic VM and guest environment to support them, not replace them with separate browser engines such as Pyodide, WebContainers or standalone WebAssembly language runtimes.

QEMU compiled to WebAssembly is how WebIDE runs Linux in the browser. This is different from running each language directly in a separate browser engine. Normal frontend JavaScript and the browser editor remain part of the interface.

For example, an environment author could define a Python environment, a Node.js environment for a web project, or an environment containing Rust and its build tools. The Nix configuration determines what is available in Linux. Each toolchain and framework must still be tested for compatibility with the browser VM.

See the [environment artifact contract](docs/DEVELOPMENT.md#environment-artifact-contract) and [runtime conformance issues](https://github.com/everhush/WebIDE/issues/7). The current showcase validates Python. Other environments remain conformance work, not built-in runtime modes.

## Current scope

WebIDE is an early, working open source showcase. Python and basic Linux commands are verified. The current interface supports UTF-8 text files and one interactive Linux terminal. Additional language environments, full desktop extension compatibility and persistent guest storage are not promised. Save important work elsewhere before refreshing, closing or resetting the workspace. Do not put secrets in the demo.

## Build or embed WebIDE

The repository includes a reusable TypeScript SDK for creating Linux sessions, running commands, managing files and exposing HTTP ports. The SDK is not yet published to npm.

With Node.js 22.18 or newer:

```sh
npm install
npm run build:sdk
npm test
```

See the [development and deployment guide](docs/DEVELOPMENT.md) to run the full IDE locally, obtain the pinned Linux and Code-OSS assets, embed the SDK and deploy your own instance.

## Verified in real browsers

The project uses Playwright and GitHub Actions to test actual Linux boot, file edits, Python execution, workspace reset and HTTP previews. [View the passing native workbench acceptance run](https://github.com/everhush/WebIDE/actions/runs/47261328593) or [download its video and screenshots](https://github.com/everhush/WebIDE/actions/runs/47261328593/artifacts/15806269968).

## Contribute

Choose an issue that interests you, read the [contribution and evidence requirements](CONTRIBUTING.md), and demonstrate your changes in a real browser. The SDK and editor use configurable Nix environments rather than hardcoded language support.

For prospective GSoC 2027 contributors, see the [prototype submission branch](https://github.com/everhush/WebIDE/tree/prototype-gsoc-2027/PROTOTYPE). Choose a working prototype based on the project vision and issues. Submit a full showcase video, a live deployed prototype and reproducible evidence. Selection depends on official program eligibility, organization acceptance and mentor review.

## License and credits

WebIDE is released under the [Apache 2.0 license](LICENSE). It builds on [Code-OSS](https://github.com/microsoft/vscode), [TryNix](https://github.com/fzakaria/trynix), [QEMU](https://www.qemu.org/) and [Nix](https://nixos.org/). Upstream components retain their respective licenses. WebIDE is an independent project and is not an official Microsoft product.
