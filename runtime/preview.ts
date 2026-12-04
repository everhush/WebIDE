import type { GuestRequest, GuestResponse } from "./http";

export class PreviewBridge {
  private readonly token = crypto.randomUUID();
  private readonly ports = new Set<number>();
  private owner?: Promise<string>;
  constructor(
    private readonly session: { http(port: number, request: GuestRequest): Promise<GuestResponse> },
  ) {}
  private async initialize() {
    const registration = await navigator.serviceWorker.register("/preview-worker.js", {
      scope: "/",
      type: "module",
    });
    await navigator.serviceWorker.ready;
    const active = registration.active;
    if (!active) throw new Error("Preview service worker is unavailable.");
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.source !== active || event.data?.type !== "preview-request" || !event.ports[0])
        return;
      const reply = event.ports[0];
      if (event.data.token !== this.token || !this.ports.has(event.data.port)) {
        reply.postMessage({ error: "Preview is closed." });
        return;
      }
      void this.session
        .http(event.data.port, event.data.request)
        .then((response) => reply.postMessage(response))
        .catch((error) => {
          reply.postMessage({
            error: error instanceof Error ? error.message : "Guest HTTP failed.",
          });
        });
    });
    return new Promise<string>((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error("Preview registration timed out."));
      }, 5000);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(data.owner);
      };
      active.postMessage({ type: "preview-owner" }, [channel.port2]);
    });
  }
  async expose(port: number) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535)
      throw new Error("Invalid preview port.");
    this.owner ??= this.initialize();
    const owner = await this.owner;
    this.ports.add(port);
    return `/preview/${owner}/${this.token}/${port}/`;
  }
  close(port: number) {
    this.ports.delete(port);
  }
}
