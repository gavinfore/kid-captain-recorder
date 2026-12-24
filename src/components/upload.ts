// One in-memory session per take. Never persist a recording or direct-upload URL.
export type UploadSession = { url?: string; confirmed: number };
type Reply = { status: number; range: string | null };
const CHUNK = 2 * 1024 * 1024; // Mux requires multiples of 256 KiB except the final chunk.

function wait(signal: AbortSignal, ms?: number) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      signal.removeEventListener("abort", cancel);
    };
    function finish() {
      cleanup();
      resolve();
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    const timer = ms === undefined ? undefined : setTimeout(finish, ms);
    signal.addEventListener("abort", cancel);
    if (ms === undefined) {
      window.addEventListener("online", finish);
      if (navigator.onLine) finish();
    }
  });
}

async function createSession(signal: AbortSignal) {
  const response = await fetch("/api/upload", {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (!response.ok) throw new Error("Upload unavailable");
  const { uploadUrl } = await response.json();
  if (typeof uploadUrl !== "string" || new URL(uploadUrl).protocol !== "https:") {
    throw new Error("Invalid upload destination");
  }
  return uploadUrl;
}

function put(
  url: string,
  range: string,
  body: Blob | null,
  signal: AbortSignal,
  onBytes: (n: number) => void,
) {
  return new Promise<Reply>((resolve, reject) => {
    signal.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Range", range);
    xhr.timeout = 120000;
    const stop = () => xhr.abort();
    function cleanup() {
      window.removeEventListener("offline", stop);
      signal.removeEventListener("abort", stop);
    }
    signal.addEventListener("abort", stop);
    window.addEventListener("offline", stop);
    xhr.onloadend = cleanup;
    xhr.upload.onprogress = (e) => {
      if (body && !signal.aborted) onBytes(e.loaded);
    };
    xhr.onload = () =>
      resolve({
        status: xhr.status,
        range: xhr.status === 308 ? xhr.getResponseHeader("Range") : null,
      });
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => resolve({ status: 0, range: null });
    try {
      xhr.send(body);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function uploadVideo(
  blob: Blob,
  session: UploadSession,
  signal: AbortSignal,
  progress: (percent: number) => void,
  retrying: (active: boolean) => void,
) {
  // Reconcile an interrupted PUT before resending anything, even the last chunk.
  let probe = !!session.url;
  let retries = 0;
  const report = (bytes: number) => progress(Math.floor((100 * bytes) / blob.size));
  while (true) {
    signal.throwIfAborted();
    if (!navigator.onLine) await wait(signal);
    if (!session.url) {
      try {
        const url = await createSession(signal);
        signal.throwIfAborted();
        session.url = url;
      } catch (error) {
        if (signal.aborted || navigator.onLine) throw error;
        continue;
      }
      continue;
    }
    const start = session.confirmed;
    const end = Math.min(start + CHUNK, blob.size);
    const range = probe ? "bytes */" + blob.size : "bytes " + start + "-" + (end - 1) + "/" + blob.size;
    const body = probe ? null : blob.slice(start, end, blob.type);
    const response = await put(session.url, range, body, signal, (n) => report(start + n));
    signal.throwIfAborted();
    const { status } = response;
    if (status >= 200 && status < 300 && (probe || end === blob.size)) {
      session.confirmed = blob.size;
      report(blob.size);
      return;
    }
    if (status === 308) {
      const match = response.range?.match(/^bytes=0-(\d+)$/i);
      if (response.range && !match) throw new Error("Invalid upload range");
      // A status probe without a Range cannot confirm any additional bytes.
      // Some cross-origin responses do not expose Range on accepted chunks.
      const next = match ? Number(match[1]) + 1 : probe ? start : end;
      if (next < start || next > end || next >= blob.size) throw new Error("Invalid upload offset");
      if (probe || next > start) {
        if (next > start) retries = 0;
        session.confirmed = next;
        report(next);
        probe = false;
        retrying(false);
        continue;
      }
    } else if (status === 404 || status === 410 || status === 403) {
      session.url = undefined;
      session.confirmed = 0;
      throw new Error("Upload session expired");
    } else if (status !== 0 && status !== 408 && status !== 429 && status < 500) {
      throw new Error("Upload rejected");
    }
    report(start);
    probe = true;
    retrying(true);
    if (navigator.onLine) {
      if (retries >= 3) throw new Error("Upload interrupted");
      await wait(signal, 500 * 2 ** retries++);
    }
  }
}
