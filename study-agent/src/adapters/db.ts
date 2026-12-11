// Dev storage: one JSON file per user. Grassroot replaces this with its database.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultState, type State } from "../feature/types";

const dir = path.join(process.cwd(), ".data");
const file = (userId: string) => path.join(dir, `scheduler_${userId.replace(/[^\w-]/g, "")}.json`);
const queues = new Map<string, Promise<unknown>>();

export async function loadState(userId: string): Promise<State> {
  try {
    return { ...defaultState(), ...JSON.parse(await readFile(file(userId), "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return defaultState();
    throw e;
  }
}

/** Serializes writes per user so a slow chat turn can't overwrite a button click. */
export function updateState<T>(userId: string, fn: (state: State) => T | Promise<T>): Promise<T> {
  const run = (queues.get(userId) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const state = await loadState(userId);
    const result = await fn(state);
    await mkdir(dir, { recursive: true });
    await writeFile(file(userId) + ".tmp", JSON.stringify(state, null, 2));
    await rename(file(userId) + ".tmp", file(userId));
    return result;
  });
  queues.set(userId, run);
  return run;
}
