import { z } from "zod";

export const digestSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/);
export const workspacePathSchema = z
  .string()
  .min(1)
  .max(240)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !path.includes("\\") &&
      !path.includes("%") &&
      [...path].every(
        (character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
      ) &&
      path.split("/").every((part) => part && part !== "." && part !== ".."),
    "Use a relative workspace path without traversal or encoded separators.",
  );
export const environmentArtifactRefSchema = z
  .object({
    version: z.literal(1),
    digest: digestSchema,
    manifestUrl: z.url(),
  })
  .strict();
export const taskSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    label: z.string().min(1).max(100),
    role: z.enum(["run", "test", "build", "start", "lint", "custom"]),
    command: z.string().min(1).max(8000),
    timeoutMs: z.number().int().min(100).max(120000).default(30000),
  })
  .strict();
// The pinned TryNix migration snapshot is taken with 512M of RAM. QEMU refuses
// to resume that snapshot with another RAM size, so larger profiles are not a
// supported launch contract until matching signed snapshots are shipped.
export const guestRamSchema = z.literal("512M");
// The descriptor pins upstream TryNix inputs; closures remain native signed binary-cache data.
export const storePathSchema = z
  .string()
  .regex(/^\/nix\/store\/[0-9abcdfghijklmnpqrsvwxyz]{32}-[A-Za-z0-9+._?=-]+$/);
export const environmentManifestSchema = z
  .object({
    version: z.literal(1),
    architecture: z.literal("x86_64"),
    runtime: z.literal("trynix-qemu-wasm"),
    storePaths: z.array(storePathSchema).min(1).max(32),
    caches: z
      .array(
        z
          .object({
            url: z.url().refine(value => {const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;}, "Use an HTTPS binary cache URL without credentials, query or fragment."),
            key: z.string().regex(/^[A-Za-z0-9._-]+:[A-Za-z0-9+/]{43}=$/),
          })
          .strict(),
      )
      .min(1)
      .max(8),
    environment: z
      .record(z.string().regex(/^[A-Z_][A-Z0-9_]{0,63}$/), z.string().max(4000))
      .default({}),
  })
  .strict()
  .superRefine((value, context) => {
    if (new Set(value.storePaths).size !== value.storePaths.length)
      context.addIssue({ code: "custom", message: "Environment store paths must be unique." });
  });
export type EnvironmentArtifactRef = z.infer<typeof environmentArtifactRefSchema>;
export type EnvironmentManifest = z.infer<typeof environmentManifestSchema>;
export type GuestRam = z.infer<typeof guestRamSchema>;
export type WorkspaceTask = z.infer<typeof taskSchema>;
