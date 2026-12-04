import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
const TARGET_DIR = resolve('dist/demo/code-oss');
const archive = process.env.CODE_OSS_ARCHIVE;
const expected = process.env.CODE_OSS_SHA256;
if (!archive || !/^[a-f0-9]{64}$/.test(expected ?? '') || createHash('sha256').update(readFileSync(archive)).digest('hex') !== expected) throw Error('Supply a trusted Code-OSS Web 1.138.0 archive with its SHA-256.');
rmSync(TARGET_DIR,{recursive:true,force:true});
mkdirSync(TARGET_DIR, {recursive:true});
// Only stage a trusted upstream distribution, never a user-uploaded archive.
execFileSync('tar', ['-xzf', archive, '-C', TARGET_DIR, '--no-same-owner', '--no-same-permissions']);
const indexHtmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Code-OSS Web Workbench</title>
  <link rel="icon" href="./favicon.ico">
  <link rel="stylesheet" href="./out/vs/workbench/workbench.web.main.internal.css">
  <style>
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: #0f172a;
      color: #cbd5e1;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    #workbench-container {
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
    }
    .loading-banner {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      font-size: 14px;
      color: #94a3b8;
      gap: 12px;
    }
    .spinner {
      width: 32px;
      height: 32px;
      border: 3px solid rgba(255, 255, 255, 0.1);
      border-top-color: #38bdf8;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  </style>
</head>
<body>
  <div id="workbench-container">
    <div class="loading-banner" id="loading-banner">
      <div class="spinner"></div>
      <div>Loading Code-OSS Web Workbench…</div>
    </div>
  </div>

  <script>
    window._VSCODE_FILE_ROOT = window.location.origin + "/code-oss/out/";
  </script>
  <script src="./out/nls.messages.js"></script>
  <script type="module">
    const workspaceId = new URLSearchParams(location.search).get("workspace");
    if (!workspaceId || !/^[a-f0-9-]{36}$/.test(workspaceId)) throw new Error("Missing workspace identifier");
    const workspaceRoot = "/workspace-" + workspaceId;
    import { create, URI, commands } from "./out/vs/workbench/workbench.web.main.internal.js";

    const container = document.getElementById("workbench-container");
    const banner = document.getElementById("loading-banner");
    const codeOssDatabaseStores = [
      "vscode-userdata-store",
      "vscode-logs-store",
      "vscode-filehandles-store"
    ];

    // Helper to write files into IndexedDB vscode-userdata-store
    async function writeFilesToIndexedDb(files, replaceExisting = false) {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open("vscode-web-db", 3);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const storeName of codeOssDatabaseStores) {
            if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("vscode-userdata-store")) {
            db.close();
            reject(new Error("Code-OSS workspace storage is unavailable."));
            return;
          }
          const tx = db.transaction("vscode-userdata-store", "readwrite");
          const store = tx.objectStore("vscode-userdata-store");
          const encoder = new TextEncoder();
          const workspaceKeys = new Set(
            Object.keys(files).map((path) => (workspaceRoot + "/") + path.replace(/^\\/+/, "")),
          );
          const writeFiles = () => {
            for (const [path, content] of Object.entries(files)) {
              const clean = path.replace(/^\\/+/, "");
              const key = (workspaceRoot + "/") + clean;
              store.put(encoder.encode(content), key);
            }
          };
          if (replaceExisting) {
            const keysReq = store.getAllKeys();
            keysReq.onsuccess = () => {
              for (const key of keysReq.result) {
                if (typeof key === "string" && key.startsWith((workspaceRoot + "/")) && !workspaceKeys.has(key)) {
                  store.delete(key);
                }
              }
              writeFiles();
            };
            keysReq.onerror = () => tx.abort();
          } else {
            writeFiles();
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error("Code-OSS workspace files could not be staged."));
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error ?? new Error("Code-OSS workspace files could not be staged."));
          };
        };
        req.onerror = () => reject(req.error ?? new Error("Code-OSS storage could not open."));
      });
    }

    // Helper to read files from IndexedDB vscode-userdata-store
    async function readFilesFromIndexedDb() {
      return new Promise((resolve) => {
        const req = indexedDB.open("vscode-web-db", 3);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("vscode-userdata-store")) {
            db.close();
            resolve({});
            return;
          }
          const tx = db.transaction("vscode-userdata-store", "readonly");
          const store = tx.objectStore("vscode-userdata-store");
          const cursorReq = store.openCursor();
          const files = Object.create(null);
          const decoder = new TextDecoder();
          cursorReq.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
              const key = String(cursor.key);
              if (key.startsWith((workspaceRoot + "/"))) {
                const relPath = key.slice((workspaceRoot + "/").length);
                if (cursor.value instanceof Uint8Array) {
                  files[relPath] = decoder.decode(cursor.value);
                }
              }
              cursor.continue();
            } else {
              db.close();
              resolve(files);
            }
          };
          cursorReq.onerror = () => {
            db.close();
            resolve({});
          };
        };
        req.onerror = () => resolve({});
      });
    }

    const config = {
      productConfiguration: {
        nameShort: "Code - OSS",
        nameLong: "Code - OSS Web",
        applicationName: "code-oss",
        dataFolderName: ".vscode-oss",
        version: "1.138.0",
        // The workspace distribution deliberately omits cloud chat/skill
        // extensions. Do not let the upstream default product metadata
        // request files that are absent from this pinned offline package.
        builtInExtensions: [],
        // This distribution does not install arbitrary marketplace
        // extensions. Leaving the upstream gallery URL enabled creates
        // cross-origin requests that cannot work from the isolated app.
        extensionsGallery: null,
        // Do not fetch the upstream Copilot/chat participant registry from
        // an offline workspace distribution.
        chatParticipantRegistry: null,
        // Keep the extension-host iframe on the pinned local distribution;
        // the upstream default points at vscode-cdn.net.
        webEndpointUrl: window.location.origin + "/code-oss",
        webEndpointUrlTemplate: window.location.origin + "/code-oss"
      },
      configurationDefaults: {
        "workbench.colorTheme": "Default Dark Modern",
        // The host workspace owns the terminal surface. These defaults
        // prevent native terminal sessions from being revived if user data
        // exists, while the scoped style below removes the native panel.
        "terminal.integrated.tabs.enabled": false,
        "terminal.integrated.tabs.showActions": "never",
        "terminal.integrated.showExitAlert": false,
        "terminal.integrated.enablePersistentSessions": false
      },
      workspaceProvider: {
        workspace: {
          folderUri: URI.parse(("vscode-userdata:" + workspaceRoot))
        },
        trusted: true,
        open: async () => true
      }
    };

    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const fileServiceSettleMs = 250;
    let fileApplyChain = Promise.resolve();
    let filesApplied = false;

    async function applyInitialFiles(msg) {
      if (!msg.files || typeof msg.files !== "object") return;

      await commands.executeCommand("workbench.action.closeAllEditors");
      await writeFilesToIndexedDb(msg.files, true);
      const fileKeys = Object.keys(msg.files);
      const active = msg.activePath || fileKeys[0];
      // The Code-OSS file service can still be opening its workspace provider
      // when the ready message is emitted. Let that provider settle before the
      // first open, then tell the parent to retry only until an editor exists.
      try {
        await commands.executeCommand("workbench.action.files.refreshFilesExplorer");
      } catch {}
      await delay(fileServiceSettleMs);
      for (const p of fileKeys) {
        if (p !== active) {
          try {
            const uri = URI.parse(("vscode-userdata:" + workspaceRoot + "/") + p.replace(/^\\/+/, ""));
            await commands.executeCommand("vscode.open", uri, { preview: false });
          } catch {}
        }
      }
      if (active) {
        try {
          const uri = URI.parse(("vscode-userdata:" + workspaceRoot + "/") + active.replace(/^\\/+/, ""));
          await commands.executeCommand("vscode.open", uri);
        } catch (openErr) {
          console.warn("Could not open initial file:", openErr);
        }
      }

      if (filesApplied || !fileKeys.length) {
        window.parent.postMessage({ type: "code-oss:files-applied", activePath: active }, window.location.origin);
        return;
      }

      for (let attempt = 0; attempt < 20; attempt++) {
        if (document.querySelector(".monaco-editor")) {
          filesApplied = true;
          window.parent.postMessage({ type: "code-oss:files-applied", activePath: active }, window.location.origin);
          return;
        }
        await delay(250);
      }
      throw new Error("Code-OSS editor did not open the workspace file.");
    }

    try {
      const workbench = await create(container, config);
      if (banner) banner.remove();
      window.__workbench = workbench;
      window.__ready = true;

      // Code-OSS still ships its built-in terminal services, but this product
      // uses the parent workbench's direct TryNix PTY instead. Hide the native
      // panel so users cannot open a second, disconnected terminal.
      const nativePanelStyle = document.createElement("style");
      nativePanelStyle.id = "webide-disable-native-terminal-panel";
      nativePanelStyle.textContent =
        "#workbench\\.parts\\.panel, .monaco-workbench > .part.panel, .monaco-workbench [aria-label^='Toggle Panel'] { display: none !important; }";
      document.head.appendChild(nativePanelStyle);

      // Clear any panel restored from Code-OSS user layout before the users can interact.
      void commands
        .executeCommand("workbench.action.closePanel")
        .catch((error) => {
          window.parent.postMessage(
            { type: "code-oss:sync-error", error: String(error) },
            window.location.origin,
          );
        });

      // Listen for file-sync control messages from parent CodeOssWorkbench
      window.addEventListener("message", async (event) => {
        if (event.origin !== window.location.origin) return;
        if (event.source !== window.parent) return;
        const msg = event.data;
        if (!msg || typeof msg !== "object") return;

        switch (msg.type) {
          case "code-oss:init-files": {
            fileApplyChain = fileApplyChain
              .then(() => applyInitialFiles(msg))
              .catch((error) => {
                window.parent.postMessage(
                  { type: "code-oss:sync-error", error: String(error) },
                  window.location.origin,
                );
                throw error;
              });
            break;
          }
          case "code-oss:open-file": {
            if (typeof msg.path === "string") {
              try {
                const uri = URI.parse(("vscode-userdata:" + workspaceRoot + "/") + msg.path.replace(/^\\/+/, ""));
                await commands.executeCommand("vscode.open", uri);
                window.parent.postMessage({ type: "code-oss:file-opened", path: msg.path }, window.location.origin);
              } catch (e) {
                console.warn("Failed to open file in editor:", e);
              }
            }
            break;
          }
          case "code-oss:update-file": {
            if (typeof msg.path === "string") {
              await writeFilesToIndexedDb({ [msg.path]: msg.content ?? "" });
              try {
                const uri = URI.parse(("vscode-userdata:" + workspaceRoot + "/") + msg.path.replace(/^\\/+/, ""));
                await commands.executeCommand("vscode.open", uri);
              } catch {}
            }
            break;
          }
          case "code-oss:request-save": {
            // Persist the active editor model before reading the file service's
            // IndexedDB snapshot. Code-OSS keeps recent edits in its model
            // until an explicit save; reading IndexedDB alone can therefore
            // return the previous workspace content.
            await commands.executeCommand("workbench.action.files.saveAll");
            await delay(fileServiceSettleMs);
            const filesObj = await readFilesFromIndexedDb();
            window.parent.postMessage({ type: "code-oss:save-response", files: filesObj }, window.location.origin);
            break;
          }
        }
      });

      // Notify the parent only after the listener is installed. The parent
      // responds immediately with the initial file snapshot.
      window.parent.postMessage({ type: "code-oss:ready" }, window.location.origin);
    } catch (err) {
      console.error("Code-OSS Workbench initialization error:", err);
      if (banner) banner.innerText = "Code-OSS Workbench failed to initialize: " + String(err);
      window.__ready = true;
      window.__error = err;
      window.parent.postMessage({ type: "code-oss:ready", error: String(err) }, window.location.origin);
    }
  </script>
</body>
</html>
`;

writeFileSync(join(TARGET_DIR, "index.html"), indexHtmlContent, "utf8");

