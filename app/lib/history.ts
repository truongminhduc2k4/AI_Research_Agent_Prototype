import { Redis } from "@upstash/redis";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { HistoryEntry } from "../types";
import { isHistoryEntry, normalizeHistoryEntry } from "./research-validation";

export const MAX_HISTORY_ENTRIES = 20;
const REDIS_HISTORY_KEY = "gamescope:shared_history";
const LOCAL_HISTORY_FILE = path.join(process.cwd(), ".gamescope-history.json");

let redisClient: Redis | undefined;
let writeQueue: Promise<void> = Promise.resolve();

export function isSharedHistoryEnabled(): boolean {
  if (process.env.ENABLE_SHARED_HISTORY === "true") return true;
  if (process.env.ENABLE_SHARED_HISTORY === "false") return false;
  return process.env.NODE_ENV !== "production";
}

function getRedis(): Redis | null {
  if (redisClient) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redisClient = new Redis({ url, token });
  return redisClient;
}

function sanitizeEntries(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const deduped = new Map<string, HistoryEntry>();
  for (const item of raw) {
    if (!isHistoryEntry(item)) continue;
    const normalized = normalizeHistoryEntry(item);
    if (!deduped.has(normalized.id)) {
      deduped.set(normalized.id, normalized);
    }
  }
  return [...deduped.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_HISTORY_ENTRIES);
}

async function readRawEntries(): Promise<HistoryEntry[]> {
  const redis = getRedis();
  if (redis) {
    const stored = await redis.get<unknown>(REDIS_HISTORY_KEY);
    return sanitizeEntries(stored);
  }

  if (process.env.VERCEL === "1") {
    return [];
  }

  try {
    const raw = await readFile(LOCAL_HISTORY_FILE, "utf8");
    return sanitizeEntries(JSON.parse(raw));
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return [];
    }
    throw error;
  }
}

async function writeRawEntries(entries: HistoryEntry[]): Promise<void> {
  const clean = sanitizeEntries(entries);
  const redis = getRedis();
  if (redis) {
    await redis.set(REDIS_HISTORY_KEY, clean);
    return;
  }

  if (process.env.VERCEL === "1") {
    return;
  }

  await mkdir(path.dirname(LOCAL_HISTORY_FILE), { recursive: true });
  const tempPath = `${LOCAL_HISTORY_FILE}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(clean, null, 2), "utf8");
  await rename(tempPath, LOCAL_HISTORY_FILE);
}

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function readSharedHistory(): Promise<HistoryEntry[]> {
  return readRawEntries();
}

export async function appendSharedHistory(
  entry: HistoryEntry,
): Promise<HistoryEntry[]> {
  return enqueueWrite(async () => {
    const existing = await readRawEntries();
    const next = sanitizeEntries([entry, ...existing]);
    await writeRawEntries(next);
    return next;
  });
}

export async function deleteSharedHistoryEntry(
  id: string,
): Promise<HistoryEntry[]> {
  return enqueueWrite(async () => {
    const existing = await readRawEntries();
    const next = existing.filter((entry) => entry.id !== id);
    await writeRawEntries(next);
    return next;
  });
}

export async function clearSharedHistory(): Promise<void> {
  return enqueueWrite(async () => {
    await writeRawEntries([]);
  });
}
