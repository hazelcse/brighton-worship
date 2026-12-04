import "server-only";

/**
 * The transposer's version, part of every stored transposed copy's path. Raise it after changing how
 * the worker transposes, so copies made by the old code are remade when next opened. Deploy the
 * worker first: a copy made before then would be stored under the new version with the old result.
 */
export const TRANSPOSER_REV = "r2";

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
  return res.arrayBuffer();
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
