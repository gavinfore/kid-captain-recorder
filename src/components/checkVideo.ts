type TrackVideo = HTMLVideoElement & {
  audioTracks?: { length: number };
  mozHasAudio?: boolean;
  captureStream?: () => MediaStream;
};

function hasAudio(video: TrackVideo) {
  if (video.audioTracks) return video.audioTracks.length > 0;
  if (typeof video.mozHasAudio === "boolean") return video.mozHasAudio;
  if (video.captureStream) {
    const stream = video.captureStream();
    try {
      return stream.getAudioTracks().length > 0;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
    }
  }
  return false;
}

// Decode locally. No camera permission or upload session is needed to inspect a file.
export async function checkVideo(file: File, limit: number, signal: AbortSignal) {
  if (!file.size || !/\.(mp4|mov|webm)$/i.test(file.name))
    throw new Error("Choose a nonempty MP4, MOV or WebM video.");
  if (file.size > 500_000_000) throw new Error("Choose a video no larger than 500 MB.");
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(file);
  let cleanup = () => {};
  try {
    await new Promise<void>((resolve, reject) => {
      const invalid = () =>
        reject(new Error("This browser couldn’t read the video. Try exporting it as an MP4."));
      const cancel = () => reject(signal.reason);
      const timer = setTimeout(invalid, 20000);
      signal.addEventListener("abort", cancel, { once: true });
      const ready = () => {
        if (
          !video.videoWidth ||
          !video.videoHeight ||
          !Number.isFinite(video.duration) ||
          video.duration <= 0
        )
          return invalid();
        if (video.duration > limit)
          return reject(
            new Error("This video is longer than 2 minutes. Trim it to 2:00 or less and try again."),
          );
        try {
          if (!hasAudio(video))
            return reject(new Error("We couldn’t detect an audio track. Choose a video with sound."));
          resolve();
        } catch {
          invalid();
        }
      };
      video.onerror = invalid;
      video.onloadeddata = () => {
        // Camera WebMs can lack duration metadata. Seek to the end to read the final timestamp.
        if (video.duration === Infinity) {
          video.onseeked = ready;
          video.currentTime = 1e7;
        } else ready();
      };
      video.src = url;
      cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
      };
    });
  } finally {
    cleanup();
    video.onerror = video.onloadeddata = video.onseeked = null;
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
