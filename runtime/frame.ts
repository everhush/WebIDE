import type { EnvironmentArtifact } from "../src/runtime/types";
import { LinuxSession } from "./session";

const config = (await (await fetch("/config.json", { cache: "no-store" })).json()) as {
  appOrigins: string[];
};
let connected = false;
window.addEventListener("message", (event) => {
  if (
    connected ||
    event.source !== parent ||
    !config.appOrigins.includes(event.origin) ||
    event.data?.type !== "browser-environment-connect" ||
    event.ports.length !== 1
  )
    return;
  connected = true;
  const port = event.ports[0];
  let directTerminalPort: MessagePort | undefined;
  const session = new LinuxSession(
    (output) => {
      port.postMessage({ event: "terminal", output });
      directTerminalPort?.postMessage(output);
    },
    (id, output) => port.postMessage({ event: "process-output", id, output }),
  );
  port.onmessage = async ({ data, ports }) => {
    if (data?.event === "terminal-port") {
      const next = ports[0];
      if (!next) return;
      directTerminalPort?.close();
      directTerminalPort = next;
      directTerminalPort.onmessage = ({ data: input }) => {
        if (typeof input === "string") session.terminal(input);
      };
      directTerminalPort.start();
      return;
    }
    if (data?.event === "terminal-input" && typeof data.input === "string") {
      session.terminal(data.input);
      return;
    }
    if (typeof data?.id !== "string" || typeof data?.method !== "string") return;
    try {
      let value: unknown;
      switch (data.method) {
        case "start":
          value = await session.start(data.value as EnvironmentArtifact);
          break;
        case "exec":
          value = await session.exec(data.value.command, data.value.timeoutMs);
          break;
        case "spawn":
          value = await session.spawn(data.value.command, data.value.timeoutMs);
          break;
        case "wait":
          value = await session.wait(data.value.id);
          break;
        case "stop":
          value = await session.stop(data.value.id);
          break;
        case "read":
          value = session.read(data.value.path);
          break;
        case "write":
          value = session.write(data.value.path, data.value.content);
          break;
        case "remove":
          value = session.remove(data.value.path);
          break;
        case "list":
          value = session.list();
          break;
        case "terminal":
          value = session.terminal(data.value.input);
          break;
        case "interrupt":
          value = session.interrupt();
          break;
        case "http":
          value = await session.http(data.value.port, data.value.request);
          break;
        case "dispose":
          session.interrupt();
          break;
        default:
          throw new Error("Unsupported environment operation.");
      }
      port.postMessage({ id: data.id, value });
    } catch (error) {
      port.postMessage({
        id: data.id,
        error: error instanceof Error ? error.message : "Environment operation failed.",
      });
    }
  };
});
for (const origin of config.appOrigins)
  parent.postMessage({ type: "browser-environment-ready" }, origin);
