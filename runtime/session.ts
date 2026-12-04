import { validateEnvironmentArtifact } from "../src/artifact";
import {
  environmentManifestSchema,
  guestRamSchema,
  workspacePathSchema,
} from "../src/schema";
import type {
  EnvironmentArtifact,
  ExecResult,
} from "../src/runtime/types";
import { decodeGuestResponse, type GuestRequest } from "./http";
import { loadNativeEnvironment } from "./native-cache";

interface FileSystem {
  mkdirTree(path: string): void;
  writeFile(path: string, content: string | Uint8Array): void;
  readFile(path: string, options?: { encoding: "utf8" }): Uint8Array | string;
  readdir(path: string): string[];
  lstat(path: string): { mode: number; size: number };
  isLink(mode: number): boolean;
  isDir(mode: number): boolean;
  unlink(path: string): void;
  rmdir(path: string): void;
  chmod(path: string, mode: number): void;
}

const DEFAULT_PROCESS_FILE_LIMIT_BLOCKS = 4096;
const MAX_PROCESS_FILE_LIMIT_BLOCKS = 131072;

function resolveProcessFileLimitBlocks(manifest: { environment: Record<string, string> }) {
  const raw = manifest.environment.WORKSPACE_PROCESS_FILE_LIMIT_BLOCKS;
  if (raw === undefined) return DEFAULT_PROCESS_FILE_LIMIT_BLOCKS;
  if (!/^\d+$/.test(raw)) throw new Error("Invalid workspace process file limit.");
  const blocks = Number(raw);
  if (
    !Number.isSafeInteger(blocks) ||
    blocks < DEFAULT_PROCESS_FILE_LIMIT_BLOCKS ||
    blocks > MAX_PROCESS_FILE_LIMIT_BLOCKS
  ) {
    throw new Error("Workspace process file limit is outside the supported range.");
  }
  return blocks;
}
interface QemuModule {
  FS: FileSystem;
  PThread?: { unusedWorkers: Worker[] };
  addRunDependency(name: string): void;
  removeRunDependency(name: string): void;
}
interface PtyMaster {
  ldisc: { writeFromLower(input: string): void };
  onWrite(listener: (value: [string | Uint8Array, () => void]) => void): void;
}
interface BackgroundProcess {
  result: Promise<ExecResult>;
  pid: string;
  stopped: boolean;
  done: boolean;
}
declare const openpty: () => { master: PtyMaster; slave: unknown };
type EngineFactory = (options: Record<string, unknown>) => Promise<QemuModule>;
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_OUTPUT = 20000;

async function verifiedFile(url: string, expected: string, alternateExpected?: string) {
  // The trusted runtime uses a distinct origin; asset fetches never send credentials.
  const response = await fetch(url, { credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error("Environment file could not be downloaded.");
  const bytes = await response.clone().arrayBuffer();
  const digest = `sha256:${[...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
  if (digest !== expected && digest !== alternateExpected) {
    throw new Error("Environment integrity check failed.");
  }
  return new Uint8Array(bytes);
}

export class LinuxSession {
  private mod?: QemuModule;
  private master?: PtyMaster;
  private transcript = "";
  private interrupts = 0;
  private starter: Record<string, string> = {};
  private queue: Promise<unknown> = Promise.resolve();
  private processes = new Map<string, BackgroundProcess>();
  private quietOutputDepth = 0;
  private quietOutputUntil = 0;
  private controlReady = false;
  private controlActive = false;
  private controlFailed = false;
  private processFileLimitBlocks = DEFAULT_PROCESS_FILE_LIMIT_BLOCKS;
  private readonly terminalOutput: (output: string) => void;
  private readonly processOutput: (id: string, output: string) => void;
  constructor(
    terminalOutput: (output: string) => void,
    processOutput: (id: string, output: string) => void = () => {},
  ) {
    this.terminalOutput = terminalOutput;
    this.processOutput = processOutput;
  }
  private fs() {
    if (!this.mod) throw new Error("Environment is not started.");
    return this.mod.FS;
  }
  private send(input: string) {
    if (!this.master) throw new Error("Environment is not started.");
    this.master.ldisc.writeFromLower(input);
  }
  private path(path: string) {
    const target = workspacePathSchema.parse(path);
    let current = "/share/workspace";
    for (const part of target.split("/")) {
      current += `/${part}`;
      let mode: number;
      try {
        mode = this.fs().lstat(current).mode;
      } catch (error) {
        if ((error as { errno?: number }).errno === 44) break;
        throw error;
      }
      if (this.fs().isLink(mode))
        throw new Error("IDE file operations cannot follow symbolic links.");
    }
    return `/share/workspace/${target}`;
  }
  async start(artifact: EnvironmentArtifact) {
    if (this.mod) throw new Error("An environment is already running.");
    if (!crossOriginIsolated)
      throw new Error("Cross-origin isolation headers are required for QEMU-Wasm.");
    artifact = await validateEnvironmentArtifact(artifact);
    const manifest = environmentManifestSchema.parse(artifact.manifest);
    this.processFileLimitBlocks = resolveProcessFileLimitBlocks(manifest);
    const machine = (await (await fetch("/guest/machine.json")).json()) as {
      ram: string;
      args: string[];
    };
    const guestRam = guestRamSchema.parse(artifact.settings?.guestRam ?? machine.ram);
    const pins = (await (await fetch("/engine-pins.json")).json()) as {
      files: { path: string; sha256: string }[];
    };
    const guest = await Promise.all(
      pins.files
        .filter(
          (file) =>
            (file.path.startsWith("guest/") && !file.path.endsWith("machine.json")) ||
            file.path === "qemu/vm.state",
        )
        .map(async (file) => ({
          path:
            file.path === "qemu/vm.state"
              ? "/pack/vm.state"
              : `/pack/${file.path.split("/").at(-1)}`,
          bytes: await verifiedFile(
            `/${file.path}`,
            `sha256:${file.sha256}`,
            file.path === "guest/initramfs.cpio.gz"
              ? "sha256:64e3edd6eab9669b8ec698ca107d4d6c745994a4de4856d94c52e29dfcaccf68"
              : undefined,
          ),
        })),
    );
    const { master, slave } = openpty();
    this.master = master;
    const decoder = new TextDecoder();
    master.onWrite(([value, consumed]) => {
      const output = typeof value === "string" ? value : decoder.decode(value, { stream: true });
      this.transcript = (this.transcript + output).slice(-2 * 1024 * 1024);
      if (!this.quietOutputDepth && performance.now() >= this.quietOutputUntil)
        this.terminalOutput(output.slice(-MAX_OUTPUT));
      queueMicrotask(consumed);
    });
    let ready!: (module: QemuModule) => void;
    let failed!: (reason: unknown) => void;
    let bootFailure: unknown;
    const filesystem = new Promise<QemuModule>((resolve, reject) => {
      ready = resolve;
      failed = reject;
    });
    const main = new URL("/qemu/out.js", location.origin).href;
    // Use the verified worker bytes in a blob owned by the separate runtime origin.
    const workerPin = pins.files.find((file) => file.path === "qemu/qemu-system-x86_64.worker.js");
    if (!workerPin) throw new Error("Runtime worker integrity pin is missing.");
    const workerBytes = await verifiedFile(`/${workerPin.path}`, `sha256:${workerPin.sha256}`);
    const workerUrl = URL.createObjectURL(
      new Blob([new Uint8Array(workerBytes).buffer], { type: "text/javascript" }),
    );
    const factory = (await import(main)).default as EngineFactory;
    const arguments_ = machine.args.map((arg) =>
      arg
        .replaceAll("{ram}", guestRam)
        .replaceAll("{pack}", "/pack")
        .replaceAll("{share}", "/share"),
    );
    void factory({
      arguments: [
        "-incoming",
        "file:/pack/vm.state",
        "-trace",
        "enable=vm_state_notify",
        ...arguments_,
      ],
      pty: slave,
      onAbort: (reason: unknown) => {
        bootFailure = new Error(`QEMU aborted: ${String(reason)}`);
      },
      mainScriptUrlOrBlob: main,
      locateFile: (name: string) =>
        name.endsWith(".worker.js") ? workerUrl : new URL(`/qemu/${name}`, location.href).href,
      preRun: [
        (module: QemuModule) => {
          module.addRunDependency("workspace-ready");
          module.FS.mkdirTree("/pack");
          module.FS.mkdirTree("/share/workspace");
          module.FS.mkdirTree("/share/nix/store");
          for (const file of guest) module.FS.writeFile(file.path, file.bytes);
          ready(module);
        },
      ],
    }).catch((error) => {
      bootFailure = error;
      failed(error);
    });
    this.mod = await filesystem;
    for (const worker of this.mod.PThread?.unusedWorkers ?? []) {
      worker.addEventListener("error", (event) => {
        bootFailure = new Error(`QEMU worker failed: ${event.message}`);
      });
      worker.addEventListener("messageerror", () => {
        bootFailure = new Error("QEMU worker could not transfer shared memory.");
      });
    }
    await loadNativeEnvironment(this.fs(), manifest);
    // Upstream resumes with one 9p device. Reopen that share with mmap-backed
    // reads so immutable toolchain files do not repeatedly traverse 9p while
    // workspace and control writes remain coherent.
    this.fs().writeFile(
      "/share/manifest",
      [
        "mkdir -p /workspace",
        `export PATH=${quote([...manifest.storePaths.map((path) => `${path}/bin`), "/bin"].join(":"))}`,
        ...Object.entries(manifest.environment)
          .filter(([key]) => key !== "PATH")
          .map(([key, value]) => `export ${key}=${quote(value)}`),
        "export TERM=xterm-256color",
        "stty rows 30 cols 120",
        "cd /",
        "",
      ].join("\n"),
    );
    this.mod.removeRunDependency("workspace-ready");
    const deadline = Date.now() + 90000;
    while (!this.transcript.includes("vm_state_notify running 1")) {
      if (bootFailure) throw bootFailure;
      if (Date.now() > deadline)
        throw new Error(`QEMU snapshot did not resume. ${this.transcript.slice(-2000)}`);
      await delay(50);
    }
    this.send("\n");
    while (!this.transcript.includes("trynix: welcome to the multiverse")) {
      if (Date.now() > deadline) throw new Error("Linux workspace mount did not become ready.");
      await delay(50);
    }
    const proof = await this.exec(
      "umount /share && mount -t 9p -o trans=virtio,version=9p2000.L,msize=512000,cache=mmap store0 /share && mount --bind /share/workspace /workspace && ifconfig lo up && printf 'workspace-ready'",
    );
    if (proof.exitCode !== 0 || !proof.stdout.includes("workspace-ready"))
      throw new Error(
        `Linux workspace initialization failed (${proof.exitCode ?? "timeout"}): ${proof.stderr || proof.stdout}`,
      );
    // The remount above replaces the pre-boot Emscripten share with the guest's
    // writable 9p share. Seed workspace files only after that boundary so they
    // remain visible to task execution, editor sync and reset.
    this.starter = { ...artifact.starter };
    for (const [path, content] of Object.entries(this.starter)) this.write(path, content);
    this.fs().mkdirTree("/share/.control");
    this.fs().writeFile(
      "/share/.control/runner",
      [
        "#!/bin/sh",
        "cd /share/.control",
        "(while sleep 0.4; do if test -f cancel && test -s pid; then target=$(cat pid); kill -KILL -$target 2>/dev/null; fi; done) &",
        "while sleep 0.15; do",
        "  test -f request || continue",
        "  rm -f request",
        "  setsid sh command >stdout 2>stderr </dev/null &",
        "  child=$!; printf '%s' \"$child\" >pid",
        '  wait "$child"; result=$?',
        "  rm -f pid cancel; sync; printf '%s' \"$result\" >status; sync",
        "done",
        "",
      ].join("\n"),
    );
    const control = await this.exec(
      "setsid sh /share/.control/runner </dev/null >/dev/null 2>&1 &",
    );
    if (control.exitCode !== 0) throw new Error("Workspace task channel failed to start.");
    this.controlReady = true;
    this.send("cd /workspace\n");
    for (const file of guest) this.fs().unlink(file.path);
  }
  write(path: string, content: string) {
    if (typeof content !== "string" || content.length > 1000000)
      throw new Error("Workspace file exceeds limit.");
    const target = this.path(path);
    this.fs().mkdirTree(target.slice(0, target.lastIndexOf("/")));
    this.fs().writeFile(target, content);
  }
  read(path: string) {
    const target = this.path(path);
    if (this.fs().lstat(target).size > 1000000)
      throw new Error("File is too large for the text editor.");
    return this.fs().readFile(target, { encoding: "utf8" }) as string;
  }
  remove(path: string) {
    this.fs().unlink(this.path(path));
  }
  list(): string[] {
    const files: string[] = [];
    const pending = [""];
    let visited = 0;
    while (pending.length) {
      const prefix = pending.pop() as string;
      for (const name of this.fs().readdir(`/share/workspace/${prefix}`)) {
        if (name === "." || name === "..") continue;
        if (++visited > 10000) throw new Error("Workspace listing exceeds 10,000 entries.");
        const relative = `${prefix}${name}`;
        workspacePathSchema.parse(relative);
        const mode = this.fs().lstat(`/share/workspace/${relative}`).mode;
        if (this.fs().isLink(mode)) continue;
        if (this.fs().isDir(mode)) pending.push(`${relative}/`);
        else files.push(relative);
      }
    }
    return files.sort();
  }
  exec(command: string, timeoutMs = 30000): Promise<ExecResult> {
    // Structured command callers render the returned result themselves. Keep
    // the marker protocol off the interactive terminal stream; only raw PTY
    // input/output should be visible in the terminal panel.
    const operation = this.queue
      .catch(() => {})
      .then(() => this.execute(command, timeoutMs, false));
    this.queue = operation;
    return operation;
  }
  private execQuiet(command: string, timeoutMs = 30000): Promise<ExecResult> {
    const operation = this.queue
      .catch(() => {})
      .then(() => this.execute(command, timeoutMs, false));
    this.queue = operation;
    return operation;
  }
  async http(port: number, request: GuestRequest) {
    if (
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      !/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(request.method) ||
      !request.path.startsWith("/") ||
      [...request.path].some((character) => character.charCodeAt(0) <= 32) ||
      request.path.length > 8000 ||
      !(request.body instanceof Uint8Array) ||
      request.body.length > 1024 * 1024
    )
      throw new Error("Invalid preview request.");
    const folder = `/share/.preview-${crypto.randomUUID()}`;
    this.fs().mkdirTree(folder);
    const headers = request.headers.filter(
      ([name, value]) =>
        ["content-type", "accept", "accept-language"].includes(name) &&
        [...value].every((character) => character.charCodeAt(0) >= 32),
    );
    const head = new TextEncoder().encode(
      [
        `${request.method} ${request.path} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        "Connection: close",
        "Accept-Encoding: identity",
        `Content-Length: ${request.body.length}`,
        ...headers.map(([name, value]) => `${name}: ${value}`),
        "",
        "",
      ].join("\r\n"),
    );
    const bytes = new Uint8Array(head.length + request.body.length);
    bytes.set(head);
    bytes.set(request.body, head.length);
    this.fs().writeFile(`${folder}/request`, bytes);
    const failures: unknown[] = [];
    let response: ReturnType<typeof decodeGuestResponse> | undefined;
    try {
      const result = await this.exec(
        `timeout 8 nc -w 2 127.0.0.1 ${port} <${folder}/request >${folder}/response`,
        10000,
      );
      if (result.timedOut || result.exitCode !== 0)
        throw new Error(
          `Guest HTTP request failed (${result.exitCode ?? "timeout"}): ${result.stdout.slice(-1000)} ${result.stderr}`,
        );
      if (this.fs().lstat(`${folder}/response`).size > 4 * 1024 * 1024)
        throw new Error("Preview response exceeds 4 MiB.");
      response = decodeGuestResponse(
        this.fs().readFile(`${folder}/response`) as Uint8Array,
        request.method === "HEAD",
      );
    } catch (error) {
      failures.push(error);
    }
    for (const cleanup of [
      () => this.fs().unlink(`${folder}/request`),
      () => this.fs().unlink(`${folder}/response`),
      () => this.fs().rmdir(folder),
    ]) {
      try {
        cleanup();
      } catch (error) {
        if ((error as { errno?: number }).errno !== 44) failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(failures, "Guest HTTP request or temporary-file cleanup failed.");
    if (!response) throw new Error("Guest HTTP response is missing.");
    return response;
  }

  private async execute(
    command: string,
    timeoutMs: number,
    emitTerminalOutput: boolean,
  ): Promise<ExecResult> {
    if (typeof command !== "string" || command.length > 8000) throw new Error("Invalid command.");
    if (this.controlReady) return this.executeControl(command, timeoutMs);
    const id = crypto.randomUUID().replaceAll("-", "");
    const marker = `WORK_${id}`;
    const interrupts = this.interrupts;
    if (!emitTerminalOutput) this.quietOutputDepth += 1;
    try {
      this.send(
        `printf '\\n%s%s:go\\n' 'WORK_' '${id}'; sh -c ${quote(command)}; printf '\\n%s%s:%s\\n' 'WORK_' '${id}' $?\n`,
      );
      const deadline = Date.now() + Math.min(120000, Math.max(100, timeoutMs));
      for (;;) {
        const transcript = this.transcript.replace(/\r+\n/g, "\n");
        const end = new RegExp(`\\n${marker}:(\\d+)\\n`).exec(transcript);
        if (end) {
          const start = transcript.indexOf(`${marker}:go\n`);
          return {
            exitCode: Number(end[1]),
            stdout: transcript.slice(start + marker.length + 4, end.index).slice(-MAX_OUTPUT),
            stderr: "",
            timedOut: false,
          };
        }
        if (this.interrupts !== interrupts) {
          await delay(50);
          return {
            exitCode: 130,
            stdout: transcript.slice(-MAX_OUTPUT),
            stderr: "Execution interrupted.",
            timedOut: false,
          };
        }
        if (Date.now() > deadline) {
          this.interrupt();
          return {
            exitCode: null,
            stdout: transcript.slice(-MAX_OUTPUT),
            stderr: "Execution timed out.",
            timedOut: true,
          };
        }
        await delay(25);
      }
    } finally {
      if (!emitTerminalOutput) {
        this.quietOutputDepth -= 1;
        this.quietOutputUntil = Math.max(this.quietOutputUntil, performance.now() + 50);
      }
    }
  }
  private readControlFile(path: string): string | undefined {
    try {
      return this.fs().readFile(path, { encoding: "utf8" }) as string;
    } catch (error) {
      if ((error as { errno?: number }).errno === 44) return undefined;
      throw error;
    }
  }
  private async executeControl(command: string, timeoutMs: number): Promise<ExecResult> {
    if (this.controlFailed) throw new Error("Workspace task channel failed. Reset the workspace.");
    const folder = "/share/.control";
    const interrupts = this.interrupts;
    const deadline = Date.now() + Math.min(120000, Math.max(100, timeoutMs));
    let cancelledAt: number | undefined;
    let timedOut = false;
    this.fs().writeFile(
      `${folder}/command`,
      `ulimit -f ${this.processFileLimitBlocks}\ncd /workspace\n${command}\n`,
    );
    this.controlActive = true;
    this.fs().writeFile(`${folder}/request`, "");
    try {
      for (;;) {
        const status = this.readControlFile(`${folder}/status`);
        if (status !== undefined && /^\d+$/.test(status)) {
          this.fs().unlink(`${folder}/status`);
          return {
            exitCode: timedOut ? null : this.interrupts !== interrupts ? 130 : Number(status),
            stdout: (this.readControlFile(`${folder}/stdout`) ?? "").slice(-MAX_OUTPUT),
            stderr: timedOut
              ? "Execution timed out."
              : (this.readControlFile(`${folder}/stderr`) ?? "").slice(-MAX_OUTPUT),
            timedOut,
          };
        }
        if (
          cancelledAt === undefined &&
          (Date.now() > deadline || this.interrupts !== interrupts)
        ) {
          timedOut = Date.now() > deadline;
          cancelledAt = Date.now();
          this.fs().writeFile(`${folder}/cancel`, "");
        }
        if (cancelledAt !== undefined && Date.now() - cancelledAt > 10000) {
          this.controlFailed = true;
          throw new Error("Workspace task channel did not recover after cancellation.");
        }
        await delay(25);
      }
    } finally {
      this.controlActive = false;
    }
  }
  interrupt() {
    this.interrupts += 1;
    if (!this.controlActive) this.send("\x03");
  }
  terminal(input: string) {
    if (typeof input !== "string" || input.length > 8000)
      throw new Error("Invalid terminal input.");
    // A structured command briefly suppresses its control markers after completion.
    // Direct terminal input is user-visible interactive work and must reopen the
    // output stream immediately, otherwise the first command after Run/Stop can
    // be swallowed by that cleanup window.
    this.quietOutputUntil = 0;
    this.send(input);
  }
  async spawn(command: string, timeoutMs: number) {
    if (this.processes.size >= 16) throw new Error("Stop a service before starting another.");
    const id = crypto.randomUUID().replaceAll("-", "");
    // Keep the spool on the mounted 9p share so the browser can observe it
    // directly. Polling guest /tmp through the serial shell is too slow under
    // QEMU load and can hide a healthy long-lived process from the UI.
    const path = `/share/.lab-${id}`;
    const started = await this.execQuiet(
      `setsid sh -c ${quote(
        `printf '%s\\n' "$$" >${path}.pid; (while test -e ${path}.pid; do sleep 3; sync ${path}.out 2>/dev/null || sync; done) & sync_pid=$!; (ulimit -f ${this.processFileLimitBlocks}; cd /workspace && sh -c ${quote(command)}) >${path}.out 2>&1; status=$?; kill "$sync_pid" 2>/dev/null || true; wait "$sync_pid" 2>/dev/null || true; sync; printf '%s\\n' "$status" >${path}.status; sync`,
      )} </dev/null >/dev/null 2>&1 &`,
    );
    if (started.exitCode !== 0) throw new Error("Process failed to start.");
    const process: BackgroundProcess = {
      result: Promise.resolve({ exitCode: null, stdout: "", stderr: "", timedOut: false }),
      pid: `${path}.pid`,
      stopped: false,
      done: false,
    };
    const result = (async () => {
      let seenOutput = "";
      const readSpool = async (file: string) => {
        return this.readControlFile(file) ?? "";
      };
      const streamOutput = async () => {
        const current = await readSpool(`${path}.out`);
        if (!current || current === seenOutput) return;
        const delta = current.startsWith(seenOutput) ? current.slice(seenOutput.length) : current;
        seenOutput = current;
        if (delta) this.processOutput(id, delta);
      };
      const capturedOutput = async () => readSpool(`${path}.out`);
      const cleanup = () => {
        for (const file of [`${path}.out`, `${path}.status`, `${path}.pid`]) {
          try {
            this.fs().unlink(file);
          } catch {}
        }
      };
      try {
        const deadline =
          timeoutMs === 0
            ? Number.POSITIVE_INFINITY
            : Date.now() + Math.min(120000, Math.max(100, timeoutMs));
        while (Date.now() < deadline) {
          if (process.stopped) {
            await streamOutput();
            return { exitCode: 143, stdout: await capturedOutput(), stderr: "", timedOut: false };
          }
          const status = await readSpool(`${path}.status`);
          await streamOutput();
          if (/^\s*\d+\s*$/.test(status))
            return {
              exitCode: Number(status.trim()),
              stdout: await capturedOutput(),
              stderr: "",
              timedOut: false,
            };
          await delay(250);
        }
        await this.stop(id);
        return {
          exitCode: null,
          stdout: await capturedOutput(),
          stderr: "Process timed out.",
          timedOut: true,
        };
      } finally {
        process.done = true;
        cleanup();
      }
    })();
    process.result = result;
    this.processes.set(id, process);
    return id;
  }
  async stop(id: string) {
    const process = this.processes.get(id);
    if (process && !process.stopped) {
      await this.execQuiet(`kill -TERM -$(cat ${quote(process.pid)}) 2>/dev/null; true`);
      process.stopped = true;
    }
  }
  wait(id: string) {
    const process = this.processes.get(id);
    if (!process) throw new Error("Process not found.");
    return process.result.finally(() => this.processes.delete(id));
  }
}
