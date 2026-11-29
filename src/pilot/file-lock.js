import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** @type {Map<string, Promise<unknown>>} */
const queues = new Map();

/** @param {unknown} pid */
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || /** @type {number} */ (pid) <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(/** @type {number} */ (pid), 0);
    return true;
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error)?.code === "EPERM";
  }
}

/** @param {string} lockPath @param {number} staleMs */
async function isLockStale(lockPath, staleMs) {
  let info;
  try {
    info = await stat(lockPath);
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error)?.code === "ENOENT";
  }
  const ageMs = Date.now() - info.mtimeMs;
  let text = "";
  try {
    text = await readFile(lockPath, "utf8");
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error)?.code === "ENOENT") return true;
  }
  if (text.trim()) {
    try {
      const parsed = JSON.parse(text);
      if (Number.isInteger(parsed?.pid)) {
        // In-process callers share the per-path queue, so a pre-existing lock owned by
        // this PID or a dead PID cannot belong to a live concurrent writer.
        if (parsed.pid === process.pid || !isPidAlive(parsed.pid)) return true;
        if (typeof parsed.createdAt === "number" && Date.now() - parsed.createdAt >= staleMs) return true;
        return false;
      }
    } catch {
      // Fall through to age-based stale check for malformed lock files.
    }
  }
  return ageMs >= staleMs;
}

/**
 * Serialize writes per canonical file path across all service instances in this process,
 * coordinate with other processes via a `.lock` file with bounded retry, and recover
 * stale locks left behind by dead or crashed processes.
 *
 * @template T
 * @param {string} filePath
 * @param {() => Promise<T> | T} work
 * @param {{ retryDelayMs?: number; maxWaitMs?: number; staleMs?: number }} [options]
 * @returns {Promise<T>}
 */
export function withFileLock(filePath, work, { retryDelayMs = 20, maxWaitMs = 5000, staleMs = 30000 } = {}) {
  const key = resolve(filePath);
  const previous = queues.get(key) ?? Promise.resolve();
  const job = previous.then(async () => {
    await mkdir(dirname(key), { recursive: true });
    const lockPath = `${key}.lock`;
    const deadline = Date.now() + maxWaitMs;
    /** @type {import("node:fs/promises").FileHandle | null} */
    let handle = null;
    while (!handle) {
      try {
        handle = await open(lockPath, "wx", 0o600);
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error)?.code !== "EEXIST") throw error;
        if (await isLockStale(lockPath, staleMs)) {
          await unlink(lockPath).catch(() => {});
          continue;
        }
        if (Date.now() >= deadline) throw error;
        await delay(retryDelayMs);
      }
    }
    try {
      await handle.writeFile(JSON.stringify({ pid: process.pid, createdAt: Date.now() }));
      return await work();
    } finally {
      await handle.close().catch(() => {});
      await unlink(lockPath).catch(() => {});
    }
  });
  const tail = job.catch(() => undefined);
  queues.set(key, tail);
  tail.finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return job;
}

/**
 * @param {string} filePath
 * @param {unknown} value
 * @param {{ indent?: number | undefined }} [options]
 */
export async function atomicWriteJson(filePath, value, { indent = 2 } = {}) {
  const target = resolve(filePath);
  await mkdir(dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(value, null, indent), { flag: "wx", mode: 0o600 });
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}
