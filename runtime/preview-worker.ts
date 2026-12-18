/// <reference lib="webworker" />
import { guestResponseHasBody, type GuestRequest, type GuestResponse } from "./http";

const worker = self as unknown as ServiceWorkerGlobalScope;
worker.addEventListener("install", (event) => event.waitUntil(worker.skipWaiting()));
worker.addEventListener("activate", (event) => event.waitUntil(worker.clients.claim()));
worker.addEventListener("message", (event) => {
  const client = event.source as Client | null;
  if (
    event.data?.type === "preview-owner" &&
    client?.type === "window" &&
    new URL(client.url).pathname === "/preview-host.html"
  )
    event.ports[0]?.postMessage({ owner: client.id });
});
const prefix = /^\/preview\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(\d{4,5})(\/.*)?$/;
let pending = 0;
async function proxy(request: Request, route: RegExpExecArray, path: string) {
  if (++pending > 16) {
    pending -= 1;
    return new Response("Preview is busy.", { status: 429 });
  }
  try {
    const owner = await worker.clients.get(route[1]);
    if (!owner || new URL(owner.url).pathname !== "/preview-host.html")
      return new Response("This workspace is closed. Open a new preview.", { status: 410 });
    if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(request.method))
      return new Response("Unsupported method.", { status: 405 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (request.body) {
      const reader = request.body.getReader();
      for (;;) {
        const value = await reader.read();
        if (value.done) break;
        size += value.value.length;
        if (size > 1024 * 1024) {
          await reader.cancel();
          return new Response("Request exceeds 1 MiB.", { status: 413 });
        }
        chunks.push(value.value);
      }
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.length;
    }
    const channel = new MessageChannel();
    const result = await new Promise<GuestResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error("Guest HTTP request timed out."));
      }, 20000);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        if (data?.error) reject(new Error(String(data.error)));
        else resolve(data as GuestResponse);
      };
      const input: GuestRequest = {
        method: request.method,
        path,
        body,
        headers: [...request.headers].filter(([name]) =>
          ["content-type", "accept", "accept-language"].includes(name),
        ),
      };
      owner.postMessage(
        { type: "preview-request", token: route[2], port: Number(route[3]), request: input },
        [channel.port2],
      );
    });
    const headers = new Headers(result.headers);
    const location = headers.get("location");
    if (location) {
      const target = new URL(location, `http://127.0.0.1:${route[3]}${path}`);
      if (["localhost", "127.0.0.1"].includes(target.hostname) && target.port === route[3])
        headers.set(
          "location",
          `/preview/${route[1]}/${route[2]}/${route[3]}${target.pathname}${target.search}`,
        );
    }
    headers.delete("set-cookie");
    // Even a preview opened directly must remain an opaque, untrusted document.
    headers.set("Content-Security-Policy", "sandbox allow-scripts");
    headers.set("Cache-Control", "no-store");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    headers.set("Cross-Origin-Embedder-Policy", "credentialless");
    return new Response(
      !guestResponseHasBody(result.status, request.method === "HEAD")
        ? null
        : new Uint8Array(result.body).buffer,
      { status: result.status, headers },
    );
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Preview unavailable.", {
      status: 502,
      headers: { "Cross-Origin-Embedder-Policy": "credentialless" },
    });
  } finally {
    pending -= 1;
  }
}
worker.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== worker.location.origin) return;
  event.respondWith(
    (async () => {
      const explicit = prefix.exec(url.pathname);
      if (explicit) return proxy(event.request, explicit, `${explicit[4] ?? "/"}${url.search}`);
      const client = event.clientId ? await worker.clients.get(event.clientId) : undefined;
      const inherited = client ? prefix.exec(new URL(client.url).pathname) : null;
      if (inherited) return proxy(event.request, inherited, `${url.pathname}${url.search}`);
      return fetch(event.request);
    })(),
  );
});
