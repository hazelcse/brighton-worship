import "server-only";

/**
 * The transposer's version, part of every kept transposed copy's path: a fingerprint the worker
 * takes of its scanner and transposer code (worker/src/worship_worker/refresh.py), so it changes by
 * itself whenever that code does. Copies made by older code are remade by the worker when it starts,
 * and otherwise when next opened. Asked of the worker at most once a minute; null if it can't be
 * reached (a kept copy is then used whatever made it).
 */
let knownRev: { rev: string; at: number } | null = null;
export async function transposerRev(): Promise<string | null> {
  if (knownRev && Date.now() - knownRev.at < 60_000) return knownRev.rev;
  const url = process.env.WORKER_URL;
  if (!url) return null;
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(5_000), cache: "no-store" });
    const rev = res.ok ? ((await res.json()) as { transposer_rev?: string }).transposer_rev : undefined;
    if (!rev) return knownRev?.rev ?? null;
    knownRev = { rev, at: Date.now() };
    return rev;
  } catch {
    return knownRev?.rev ?? null;
  }
}

/** The version a transposed file from the worker was made by (its X-Transposer-Rev header). */
export function revOf(res: Response): string | null {
  const rev = res.headers.get("x-transposer-rev");
  if (rev) knownRev = { rev, at: Date.now() };
  return rev;
}

/** Calls the songsheet worker (worker/), which stores, converts and scans songsheets. */
export async function workerFetch<T>(path: string, init: RequestInit = {}, timeoutMs = 90_000): Promise<T> {
  const url = process.env.WORKER_URL;
  const token = process.env.WORKER_TOKEN;
  if (!url || !token) throw new Error("The songsheet worker isn't configured (WORKER_URL / WORKER_TOKEN).");

  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch {
    throw new Error("The songsheet scanner isn't reachable right now. Please try again in a minute.");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(body?.detail ?? `The songsheet scanner returned an error (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** A file from the worker (workerFetch is for JSON). `failed`: what to say if it gives no reason. */
export async function workerFile(path: string, body: FormData, failed: string, timeoutMs = 90_000): Promise<ArrayBuffer> {
  return (await workerFileWithRev(path, body, failed, timeoutMs)).bytes;
}

/** workerFile, plus the transposer version that made it (for a transposed file). */
export async function workerFileWithRev(path: string, body: FormData, failed: string, timeoutMs = 90_000): Promise<{ bytes: ArrayBuffer; rev: string | null }> {
  const url = process.env.WORKER_URL;
  const token = process.env.WORKER_TOKEN;
  if (!url || !token) throw new Error("The songsheet worker isn't configured.");
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, { method: "POST", body, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch {
    throw new Error("The songsheet worker isn't reachable right now. Please try again in a minute.");
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(err?.detail ?? `${failed} (${res.status})`);
  }
  return { bytes: await res.arrayBuffer(), rev: revOf(res) };
}

export type UploadResult = {
  file_name: string;
  version_id?: string;
  song_id?: string | null;
  status: "done" | "failed" | "duplicate" | "exists";
  title?: string | null;
  /** With status "exists": the artist of the song already in the library. */
  artist?: string | null;
  key?: string | null;
  issues?: { code: string; severity: "error" | "warning" | "info"; message: string }[];
  error?: string;
  /** After uploading or replacing a songsheet: whether Google Drive got the file too. */
  drive?: { status: "updated" | "added" | "not_configured" | "failed"; message: string };
};

/** One of a song's songsheets in the Google Drive folder, when it has more than one. */
export type DriveDuplicate = {
  id: string;
  name: string;
  modified_time: string | null;
  modified_by: string | null;
  link: string | null;
  google_doc: boolean;
  /** The copy the app uses now. */
  in_app: boolean;
  /** The name of an earlier file in the list with exactly the same contents. */
  same_as: string | null;
};
