import { validateEnvironmentArtifact } from "../artifact";
import { createPreviewHost } from "./preview";
import type {
  BrowserEnvironment,
  EnvironmentArtifact,
  ExecOptions,
  ExecResult,
  ProcessHandle,
  WorkspaceSession,
} from "./types";

export class TryNixEnvironment implements BrowserEnvironment {
  private readonly container: HTMLElement;
  private readonly origin: string;

  constructor(container: HTMLElement, origin: string) {
    this.container = container;
    this.origin = origin;
  }
  async start(environment: EnvironmentArtifact): Promise<WorkspaceSession> {
    environment = await validateEnvironmentArtifact(environment);
    let current = await this.boot(environment);
    const listeners = new Set<(output: string) => void>();
    const subscribe = () =>
      current.terminal().subscribe((output) => {
        for (const listener of listeners) listener(output);
      });
    let unsubscribe = subscribe();
    let disposed = false;
    return {
      fs: {
        read: (path) => current.fs.read(path),
        write: (path, content) => current.fs.write(path, content),
        list: () => current.fs.list(),
        remove: (path) => current.fs.remove(path),
      },
      exec: (command, options) => current.exec(command, options),
      spawn: (command, options) => current.spawn(command, options),
      expose: (port) => current.expose(port),
      terminal: () => ({
        write: (input) => current.terminal().write(input),
        connect: (port) => current.terminal().connect(port),
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      }),
      reset: async () => {
        if (disposed) throw new Error("Environment disposed.");
        unsubscribe();
        await current.dispose();
        current = await this.boot(environment);
        if (disposed) {
          await current.dispose();
          throw new Error("Environment disposed.");
        }
        unsubscribe = subscribe();
      },
      dispose: async () => {
        disposed = true;
        unsubscribe();
        listeners.clear();
        await current.dispose();
      },
    };
  }
  private async boot(environment: EnvironmentArtifact): Promise<Omit<WorkspaceSession, "reset">> {
    const origin = new URL(this.origin).origin;
    if (origin === location.origin)
      throw new Error("Browser environments require a separate origin.");
    const frame = document.createElement("iframe");
    frame.src = `${origin}/`;
    frame.title = "Isolated Linux environment";
    // A separate trusted runtime origin is required for SharedArrayBuffer. Guest HTML remains opaque in the preview bridge.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.allow = "cross-origin-isolated";
    frame.className = "h-1 w-1 border-0";
    const channel = new MessageChannel();
    const pending = new Map<
      string,
      {
        resolve(value: unknown): void;
        reject(error: Error): void;
        timer?: ReturnType<typeof setTimeout>;
      }
    >();
    const listeners = new Set<(output: string) => void>();
    const processListeners = new Map<string, Set<(output: string) => void>>();
    const processBuffers = new Map<string, string>();
    let disposed = false;
    const rpc = <T>(method: string, value?: unknown, timeout = 150000): Promise<T> => {
      if (disposed) return Promise.reject(new Error("Environment disposed."));
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        const timer =
          timeout > 0
            ? setTimeout(() => {
                pending.delete(id);
                reject(new Error("Browser environment operation timed out."));
              }, timeout)
            : undefined;
        pending.set(id, { resolve: (value) => resolve(value as T), reject, timer });
        channel.port1.postMessage({ id, method, value });
      });
    };
    channel.port1.onmessage = ({ data }) => {
      if (data?.event === "terminal" && typeof data.output === "string") {
        for (const listener of listeners) listener(data.output.slice(-20000));
        return;
      }
      if (
        data?.event === "process-output" &&
        typeof data.id === "string" &&
        typeof data.output === "string"
      ) {
        const listenersForProcess = processListeners.get(data.id);
        if (listenersForProcess?.size) {
          for (const listener of listenersForProcess) listener(data.output);
        } else {
          processBuffers.set(
            data.id,
            `${processBuffers.get(data.id) ?? ""}${data.output}`.slice(-20000),
          );
        }
        return;
      }
      const entry = pending.get(data?.id);
      if (!entry) return;
      pending.delete(data.id);
      clearTimeout(entry.timer);
      if (typeof data.error === "string") entry.reject(new Error(data.error));
      else entry.resolve(data.value);
    };
    try {
      const ready = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          window.removeEventListener("message", onReady);
          reject(new Error("Isolated runtime did not load."));
        }, 30000);
        function onReady(event: MessageEvent) {
          if (
            event.source !== frame.contentWindow ||
            event.origin !== origin ||
            event.data?.type !== "browser-environment-ready"
          )
            return;
          clearTimeout(timer);
          window.removeEventListener("message", onReady);
          // Require both the expected runtime origin and the exact iframe source.
          frame.contentWindow?.postMessage({ type: "browser-environment-connect" }, origin, [
            channel.port2,
          ]);
          resolve();
        }
        window.addEventListener("message", onReady);
      });
      this.container.append(frame);
      await ready;
      await rpc("start", environment, 600000);
    } catch (error) {
      channel.port1.close();
      frame.remove();
      throw error;
    }
    const exec = async (command: string, options: ExecOptions = {}) => {
      const onAbort = () => {
        void rpc("interrupt").catch((error) => {
          for (const listener of listeners) listener(`Interrupt failed: ${String(error)}`);
        });
      };
      if (options.signal?.aborted) throw new Error("Execution aborted.");
      options.signal?.addEventListener("abort", onAbort, { once: true });
      const timeoutMs = options.timeoutMs ?? 60000;
      try {
        return await rpc<ExecResult>("exec", { command, timeoutMs }, timeoutMs + 15000);
      } finally {
        options.signal?.removeEventListener("abort", onAbort);
      }
    };
    let preview: Awaited<ReturnType<typeof createPreviewHost>> | undefined;
    let creatingPreview: Promise<Awaited<ReturnType<typeof createPreviewHost>>> | undefined;
    const container = this.container;
    return {
      fs: {
        read: (path) => rpc<string>("read", { path }),
        write: (path, content) => rpc<void>("write", { path, content }),
        list: () => rpc<string[]>("list"),
        remove: (path) => rpc<void>("remove", { path }),
      },
      exec,
      async spawn(command, options = {}): Promise<ProcessHandle> {
        if (options.signal?.aborted) throw new Error("Execution aborted.");
        const timeoutMs = options.timeoutMs ?? 0;
        const id = await rpc<string>("spawn", { command, timeoutMs });
        const stop = () => rpc<void>("stop", { id });
        const onAbort = () => {
          void stop().catch((error) => {
            for (const listener of listeners) listener(`Stop failed: ${String(error)}`);
          });
        };
        options.signal?.addEventListener("abort", onAbort, { once: true });
        if (options.signal?.aborted) onAbort();
        const completion = rpc<ExecResult>(
          "wait",
          { id },
          timeoutMs === 0 ? 0 : timeoutMs + 10000,
        ).finally(() => {
          options.signal?.removeEventListener("abort", onAbort);
          processListeners.delete(id);
          processBuffers.delete(id);
        });
        // Disposal can cancel a background handle before its caller awaits completion.
        void completion.catch(() => {});
        return {
          id,
          completion,
          stop,
          subscribe: (listener) => {
            const listenersForProcess = processListeners.get(id) ?? new Set();
            listenersForProcess.add(listener);
            processListeners.set(id, listenersForProcess);
            const buffered = processBuffers.get(id);
            if (buffered) {
              processBuffers.delete(id);
              listener(buffered);
            }
            return () => {
              listenersForProcess.delete(listener);
              if (!listenersForProcess.size) processListeners.delete(id);
            };
          },
        };
      },
      terminal: () => ({
        write: (input) => {
          if (disposed) return;
          channel.port1.postMessage({ event: "terminal-input", input });
        },
        connect: (port) => {
          if (disposed) {
            port.close();
            return;
          }
          channel.port1.postMessage({ event: "terminal-port" }, [port]);
        },
        subscribe: (listener) => {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      }),
      async expose(port) {
        creatingPreview ??= createPreviewHost(container, origin, (port, request) =>
          rpc("http", { port, request }),
        );
        try {
          preview = await creatingPreview;
        } catch (error) {
          creatingPreview = undefined;
          throw error;
        }
        if (disposed) {
          preview.dispose();
          throw new Error("Environment disposed.");
        }
        return preview.expose(port);
      },
      async dispose() {
        if (disposed) return;
        preview?.dispose();
        let failure: unknown;
        try {
          await rpc("dispose", undefined, 2000);
        } catch (error) {
          failure = error;
        }
        disposed = true;
        channel.port1.close();
        frame.remove();
        listeners.clear();
        processListeners.clear();
        processBuffers.clear();
        for (const entry of pending.values()) {
          clearTimeout(entry.timer);
          entry.reject(new Error("Environment disposed."));
        }
        pending.clear();
        if (failure) throw failure;
      },
    };
  }
}
