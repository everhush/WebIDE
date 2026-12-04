import { environmentManifestSchema, environmentArtifactRefSchema, guestRamSchema, workspacePathSchema, type GuestRam } from "./schema";
import type { EnvironmentArtifact } from "./runtime/types";

/** Stable digest of the normalized manifest, independent of input JSON property order. */
export async function manifestDigest(input: unknown): Promise<string> {
  const manifest = environmentManifestSchema.parse(input);
  const canonical = { ...manifest, environment: Object.fromEntries(Object.entries(manifest.environment).sort(([a],[b])=>a<b?-1:a>b?1:0)) };
  const bytes = new TextEncoder().encode(JSON.stringify(canonical));
  return "sha256:" + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), n=>n.toString(16).padStart(2,"0")).join("");
}
export async function createEnvironmentArtifact(input: unknown, starter: Record<string,string>, manifestUrl: string, settings?: {guestRam?: GuestRam}): Promise<EnvironmentArtifact> {
  const manifest = environmentManifestSchema.parse(input);
  const reference = environmentArtifactRefSchema.parse({version:1,digest:await manifestDigest(manifest),manifestUrl});
  if (settings?.guestRam !== undefined) guestRamSchema.parse(settings.guestRam);
  const files: Record<string,string> = Object.create(null);
  let total = 0;
  if (Object.keys(starter).length > 1000) throw new Error("Too many starter files.");
  for (const [path,content] of Object.entries(starter)) {
    workspacePathSchema.parse(path);
    if (typeof content !== "string" || content.length > 1000000 || (total += content.length)>10000000) throw new Error("Starter files exceed size limits.");
    files[path] = content;
  }
  return {reference,manifest,starter:files,settings};
}
export async function validateEnvironmentArtifact(artifact: EnvironmentArtifact): Promise<EnvironmentArtifact> {
  const reference = environmentArtifactRefSchema.parse(artifact.reference);
  const verified = await createEnvironmentArtifact(artifact.manifest,artifact.starter,reference.manifestUrl,artifact.settings);
  if (reference.digest !== verified.reference.digest) throw new Error("Environment manifest digest mismatch.");
  return verified;
}
