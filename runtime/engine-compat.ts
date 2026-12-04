/** Correct UTIME_NOW / UTIME_OMIT in the pinned engine's Emscripten syscall bridge.
 * Upstream's generated wrapper treats these nanosecond sentinels as timestamps,
 * poisoning MEMFS dates and crashing doStat's BigInt conversion on guest writes.
 * Applied only after the original upstream asset passes SHA-256 verification.
 */
export function applyEngineCompatibility(source: string) {
  const pthread = 'worker = new Worker(pthreadMainJs, {\n    type: "module"\n   });';
  if (!source.includes(pthread)) throw new Error("Pinned engine worker loader changed.");
  // Chromium rejects module blob workers in an opaque origin. The upstream bootstrap is
  // classic-script compatible and imports the engine dynamically; shared memory stays local.
  source = source.replace(pthread, 'worker = new Worker(pthreadMainJs, { type: "classic" });');
  const procLink = "      var ret = {\n       parent: null,\n       mount: {";
  if (!source.includes(procLink)) throw new Error("Pinned engine proc-fd ABI changed.");
  // QEMU chmods /proc/self/fd/N after creation; these synthetic nodes must be links.
  source = source.replace(
    procLink,
    "      var ret = {\n       parent: null,\n       mode: 40960 | 511,\n       mount: {",
  );
  const linkCall = "  linkpath = SYSCALLS.calculateAt(newdirfd, linkpath);";
  if (!source.includes(linkCall)) throw new Error("Pinned engine symlink ABI changed.");
  // This generated syscall also omits conversion of its two C string pointers.
  source = source.replace(
    linkCall,
    `  target = SYSCALLS.getStr(target);\n  linkpath = SYSCALLS.getStr(linkpath);\n${linkCall}`,
  );
  const start = source.indexOf("function ___syscall_utimensat(");
  const end = source.indexOf("\nfunction ", start + 1);
  if (start < 0 || end < 0) throw new Error("Pinned engine utimensat wrapper changed.");
  const original = source.slice(start, end);
  const begin = original.indexOf("   var seconds = readI53FromI64(times);");
  const finish = original.indexOf("  }\n  FS.utime(path, atime, mtime);", begin);
  if (begin < 0 || finish < 0) throw new Error("Pinned engine timestamp ABI changed.");
  const replacement = `   var previous = FS.stat(path);
   var readTimestamp = (pointer, prior) => {
    var seconds = readI53FromI64(pointer);
    var nanoseconds = HEAP32[(((pointer) + (8)) >>> 2) >>> 0];
    if (nanoseconds === 1073741823) return Date.now();
    if (nanoseconds === 1073741822) return prior.getTime();
    var timestamp = seconds * 1000 + nanoseconds / 1000000;
    if (nanoseconds < 0 || nanoseconds >= 1000000000 || !Number.isFinite(new Date(timestamp).getTime())) throw new FS.ErrnoError(28);
    return timestamp;
   };
   atime = readTimestamp(times, previous.atime);
   mtime = readTimestamp(times + 16, previous.mtime);
`;
  return (
    source.slice(0, start) +
    original.slice(0, begin) +
    replacement +
    original.slice(finish) +
    source.slice(end)
  );
}

export function applyCacheCompatibility(source: string) {
  const call = "cachePromise ??= caches.open(CACHE_NAME).catch(() => null);";
  if (!source.includes(call)) throw new Error("Pinned upstream cache wrapper changed.");
  // Persistent caching is explicitly disabled in the opaque VM, not attempted then suppressed.
  return source.replace(call, "cachePromise ??= Promise.resolve(null);");
}
