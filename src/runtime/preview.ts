import type { PreviewHandle } from "./types";

/** Untrusted preview documents receive HTTP access only, never the VM command/filesystem port. */
export async function createPreviewHost(
  container: HTMLElement,
  origin: string,
  http: (port: number, request: unknown) => Promise<unknown>,
) {
  const frame = document.createElement("iframe");
  frame.src = `${origin}/preview-host.html`;
  frame.title = "Guest HTTP bridge";
  frame.className = "h-1 w-1 border-0";
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  const channel = new MessageChannel();
  const ports = new Set<number>();
  const pending = new Map<
    string,
    {
      resolve(value: string): void;
      reject(error: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    ports.clear();
    channel.port1.close();
    frame.remove();
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error("Preview closed."));
    }
    pending.clear();
  }
  channel.port1.onmessage = ({ data }) => {
    if (data?.event === "http") {
      if (!ports.has(data.port)) {
        channel.port1.postMessage({
          event: "http-response",
          id: data.id,
          error: "Port is not exposed.",
        });
        return;
      }
      void http(data.port, data.request)
        .then((value) => {
          if (!disposed) channel.port1.postMessage({ event: "http-response", id: data.id, value });
        })
        .catch((error) => {
          if (!disposed)
            channel.port1.postMessage({
              event: "http-response",
              id: data.id,
              error: String(error),
            });
        });
      return;
    }
    const entry = pending.get(data?.id);
    if (!entry) return;
    pending.delete(data.id);
    clearTimeout(entry.timer);
    if (data.error) entry.reject(new Error(String(data.error)));
    else entry.resolve(data.value);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        window.removeEventListener("message", ready);
        reject(new Error("Preview host did not load."));
      }, 15000);
      function ready(event: MessageEvent) {
        if (
          event.source !== frame.contentWindow ||
          event.origin !== origin ||
          event.data?.type !== "preview-ready"
        )
          return;
        clearTimeout(timer);
        window.removeEventListener("message", ready);
        frame.contentWindow?.postMessage({ type: "preview-connect" }, origin, [channel.port2]);
        resolve();
      }
      window.addEventListener("message", ready);
      container.append(frame);
    });
  } catch (error) {
    dispose();
    throw error;
  }
  const request = (method: string, port: number) =>
    new Promise<string>((resolve, reject) => {
      if (disposed) {
        reject(new Error("Preview closed."));
        return;
      }
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Preview operation timed out."));
      }, 15000);
      pending.set(id, { resolve, reject, timer });
      channel.port1.postMessage({ id, method, port });
    });
  return {
    async expose(port: number): Promise<PreviewHandle> {
      if (!Number.isInteger(port) || port < 1024 || port > 65535)
        throw new Error("Invalid preview port.");
      ports.add(port);
      try {
        const path = await request("expose", port);
        const url = new URL(path, origin);
        if (url.origin !== origin) throw new Error("Invalid preview origin.");
        return {
          url: url.href,
          close: async () => {
            ports.delete(port);
            await request("close", port);
          },
        };
      } catch (error) {
        ports.delete(port);
        throw error;
      }
    },
    dispose,
  };
}
