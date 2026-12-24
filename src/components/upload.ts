// One signal covers both the setup request and the direct upload.
export async function uploadVideo(blob: Blob, signal: AbortSignal, progress: (value: number) => void) {
  const response = await fetch("/api/upload", {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (!response.ok) throw new Error("Upload unavailable");
  const { uploadUrl } = await response.json();
  signal.throwIfAborted();
  if (typeof uploadUrl !== "string" || new URL(uploadUrl).protocol !== "https:") {
    throw new Error("Invalid upload destination");
  }

  // XHR exposes byte-level progress. Wait for the response before showing success.
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.timeout = 300000;
    const cancel = () => xhr.abort();
    signal.addEventListener("abort", cancel, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", cancel);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total) progress(Math.round((100 * e.loaded) / e.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Upload rejected"));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error("Upload interrupted"));
    xhr.send(blob);
  });
}
