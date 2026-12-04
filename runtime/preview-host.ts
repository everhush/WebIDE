import type { GuestRequest, GuestResponse } from "./http";
import { PreviewBridge } from "./preview";

const { appOrigins } = (await (await fetch("/config.json", { cache: "no-store" })).json()) as {
  appOrigins: string[];
};
let connected = false;
window.addEventListener("message", (event) => {
  if (
    connected ||
    event.source !== parent ||
    !appOrigins.includes(event.origin) ||
    event.data?.type !== "preview-connect" ||
    event.ports.length !== 1
  )
    return;
  connected = true;
  const channel = event.ports[0];
  const requests = new Map<
    string,
    {
      resolve(value: GuestResponse): void;
      reject(reason: Error): void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const bridge = new PreviewBridge({
    http: (port: number, request: GuestRequest) =>
      new Promise((resolve, reject) => {
        const id = crypto.randomUUID();
        const timer = setTimeout(() => {
          requests.delete(id);
          reject(new Error("Preview timed out."));
        }, 20000);
        requests.set(id, { resolve, reject, timer });
        channel.postMessage({ event: "http", id, port, request });
      }),
  });
  channel.onmessage = async ({ data }) => {
    if (data?.event === "http-response") {
      const request = requests.get(data.id);
      if (!request) return;
      requests.delete(data.id);
      clearTimeout(request.timer);
      if (data.error) request.reject(new Error(String(data.error)));
      else request.resolve(data.value);
      return;
    }
    try {
      if (data.method !== "expose" && data.method !== "close")
        throw new Error("Unsupported preview operation.");
      const value =
        data.method === "expose" ? await bridge.expose(data.port) : bridge.close(data.port);
      channel.postMessage({ id: data.id, value });
    } catch (error) {
      channel.postMessage({
        id: data.id,
        error: error instanceof Error ? error.message : "Preview unavailable.",
      });
    }
  };
});
for (const origin of appOrigins) parent.postMessage({ type: "preview-ready" }, origin);
