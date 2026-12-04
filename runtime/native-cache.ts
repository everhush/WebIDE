import { type EnvironmentManifest, storePathSchema } from "../src/schema";

type NarInfo = {
  storePath: string;
  references: string[];
  narHash: string;
  narSize: number;
  url: string;
  substituter: string;
};
type Cache = EnvironmentManifest["caches"][number];
type Substituters = {
  fetchNarinfo(digest: string, caches: Cache[]): Promise<{ info: NarInfo }>;
  verify(info: NarInfo, caches: Cache[]): Promise<boolean | null>;
};
type Store = {
  fetchNar(info: NarInfo, progress: (bytes: number) => void): Promise<unknown[]>;
  writeEntries(fs: unknown, root: string, entries: unknown[]): void;
};

export const DEFAULT_NATIVE_CACHE_CONCURRENCY = 2;
export const MAX_NATIVE_CACHE_CONCURRENCY = 4;

export type NativeCacheAdapters = {
  substituters: Substituters;
  store: Store;
};

export type NativeCacheLoadResult = {
  paths: number;
  bytes: number;
};

function resolveConcurrency(environment: Record<string, string>) {
  const raw = environment.NATIVE_CACHE_CONCURRENCY;
  if (raw === undefined) return DEFAULT_NATIVE_CACHE_CONCURRENCY;
  if (!/^\d+$/.test(raw)) throw new Error("Invalid native cache concurrency.");
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_NATIVE_CACHE_CONCURRENCY) {
    throw new Error("Native cache concurrency is outside the supported range.");
  }
  return value;
}

async function mapConcurrent<T, R>(
  items: readonly T[],
  concurrency: number,
  operation: (item: T) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      for (;;) {
        const index = next++;
        if (index >= items.length) return;
        results[index] = await operation(items[index]);
      }
    }),
  );
  return results;
}

function validateNarInfo(path: string, info: NarInfo, caches: Cache[]) {
  if (info.storePath !== path) throw new Error("Environment cache store path mismatch.");
  if (!/^sha256:/.test(info.narHash) || !Number.isSafeInteger(info.narSize) || info.narSize <= 0)
    throw new Error("Environment archive integrity metadata is missing.");
  const archive = new URL(info.url, `${info.substituter}/`);
  if (archive.origin !== new URL(info.substituter).origin || archive.username || archive.password)
    throw new Error("Environment archive must remain on its configured cache origin.");
  if (!caches.some((cache) => new URL(cache.url).origin === archive.origin))
    throw new Error("Environment archive origin is not an allowed cache.");
}

export async function hydrateNativeEnvironment(
  fs: unknown,
  manifest: EnvironmentManifest,
  { substituters, store }: NativeCacheAdapters,
): Promise<NativeCacheLoadResult> {
  const concurrency = resolveConcurrency(manifest.environment);
  const pending = [...manifest.storePaths];
  const seen = new Set<string>();
  let totalBytes = 0;

  while (pending.length) {
    const paths: string[] = [];
    while (pending.length && paths.length < concurrency) {
      const path = storePathSchema.parse(pending.shift());
      if (seen.has(path)) continue;
      if (seen.size >= 2000) throw new Error("Environment closure exceeds path limit.");
      seen.add(path);
      paths.push(path);
    }

    const resolved = await mapConcurrent(paths, concurrency, async (path) => {
      const { info } = await substituters.fetchNarinfo(
        path.slice("/nix/store/".length, "/nix/store/".length + 32),
        manifest.caches,
      );
      if ((await substituters.verify(info, manifest.caches)) !== true)
        throw new Error("Environment cache signature or store path verification failed.");
      validateNarInfo(path, info, manifest.caches);
      return { path, info };
    });

    totalBytes += resolved.reduce((sum, { info }) => sum + info.narSize, 0);
    if (totalBytes > 1536 * 1024 * 1024)
      throw new Error("Environment closure exceeds memory limit.");

    const references = await mapConcurrent(resolved, concurrency, async ({ path, info }) => {
      const entries = await store.fetchNar(info, () => {});
      // Keep writes synchronous and confined to one event-loop turn. Fetches are
      // bounded above, but Emscripten FS writes must never overlap.
      store.writeEntries(fs, `/share${path}`, entries);
      return info.references.map((reference) => `/nix/store/${reference}`);
    });
    pending.push(...references.flat());
  }

  return { paths: seen.size, bytes: totalBytes };
}

// Only this runtime adapter handles native cache data. No build/evaluation runs in the app.
export async function loadNativeEnvironment(fs: unknown, manifest: EnvironmentManifest) {
  const substitutersUrl = new URL("/upstream/js/substituters.js", location.origin).href;
  const storeUrl = new URL("/upstream/js/store.js", location.origin).href;
  const substituters = (await import(substitutersUrl)) as Substituters;
  const store = (await import(storeUrl)) as Store;
  return hydrateNativeEnvironment(fs, manifest, { substituters, store });
}
