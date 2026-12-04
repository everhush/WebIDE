import { workspacePathSchema } from "./schema";
/** Same-origin, trusted Code-OSS distribution only. Guest previews must never use this origin. */
export class CodeOssEditor {
  private frame: HTMLIFrameElement;
  private pending = false;
  private disposed = false;
  private cancel?: () => void;
  private readonly readiness: Promise<unknown>;
  constructor(container: HTMLElement, url = "/code-oss/index.html") {
    const target = new URL(url, location.href);
    if (target.origin !== location.origin) throw new Error("Code-OSS must use the app origin.");
    this.frame = document.createElement("iframe");
    this.frame.title = "Code-OSS Web";
    target.searchParams.set('workspace',crypto.randomUUID());
    this.frame.src = target.href;
    this.readiness = this.request("", "code-oss:ready", {}, false);
    void this.readiness.catch(()=>{});
    container.append(this.frame);
  }
  private request(type: string, response: string, data: object = {}, send = true): Promise<any> {
    if (this.disposed || this.pending) return Promise.reject(new Error("Editor unavailable or busy."));
    this.pending = true;
    return new Promise((resolve, reject) => {
      const finish = (error?: Error, value?: unknown) => {
        clearTimeout(timer);
        window.removeEventListener("message", listener);
        this.pending = false;
        this.cancel = undefined;
        if (error) reject(error); else resolve(value);
      };
      const listener = (event: MessageEvent) => {
        if (event.origin !== location.origin || event.source !== this.frame.contentWindow) return;
        if (event.data?.type === "code-oss:sync-error" || (event.data?.type === response && event.data.error)) finish(new Error(String(event.data.error)));
        else if (event.data?.type === response) finish(undefined, event.data);
      };
      const timer = setTimeout(() => finish(new Error("Code-OSS response timed out.")), 45000);
      this.cancel = () => finish(new Error("Editor disposed."));
      window.addEventListener("message", listener);
      if(send) this.frame.contentWindow?.postMessage({ type, ...data }, location.origin);
    });
  }
  ready() { return this.readiness; }
  async load(files: Record<string,string>, activePath?: string) {
    await this.readiness;
    for (const path of Object.keys(files)) workspacePathSchema.parse(path);
    await this.request("code-oss:init-files", "code-oss:files-applied", { files, activePath });
  }
  async save(): Promise<Record<string,string>> {
    await this.readiness;
    const response = await this.request("code-oss:request-save", "code-oss:save-response");
    if (!response.files || typeof response.files !== "object") throw Error("Invalid editor files.");
    const result: Record<string,string> = Object.create(null);
    for (const [path, value] of Object.entries(response.files)) {
      workspacePathSchema.parse(path);
      if (typeof value !== "string") throw Error("Invalid file contents.");
      result[path] = value;
    }
    return result;
  }
  dispose() { this.disposed = true; this.cancel?.(); this.frame.remove(); }
}
