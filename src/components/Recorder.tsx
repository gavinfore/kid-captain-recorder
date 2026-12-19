"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Status =
  | "idle" // camera off
  | "starting" // waiting for camera permission
  | "previewing" // camera on, not recording
  | "countdown" // 3-2-1 before recording
  | "recording"
  | "recorded" // reviewing the take
  | "uploading";

const MAX_SECONDS = 120; // TODO: confirm max length with Ryan
const COUNTDOWN_SECONDS = 3;
const WARN_SECONDS = 10; // show "time almost up" when this many seconds are left
const VIDEO_BITS_PER_SECOND = 2_500_000; // ~37 MB for 2 minutes, keeps phone uploads reasonable

// Pick a format the current browser can record (Safari prefers mp4, Chrome webm).
function pickMimeType() {
  const options = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

// Turn a getUserMedia error into a message a parent can act on.
function cameraErrorMessage(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Camera or microphone access was blocked. Allow access in your browser settings (usually the camera icon in the address bar), then try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No camera or microphone was found on this device.";
    case "NotReadableError":
    case "AbortError":
      return "Your camera is being used by another app (like Zoom or FaceTime). Close it and try again.";
    default:
      return "Could not start the camera or microphone. Please try again.";
  }
}

// Every recording is this size. We draw the camera into a canvas of this size and record the
// canvas, because Safari otherwise adds black bars when the camera changes size mid-recording.
const OUT_WIDTH = 1280;
const OUT_HEIGHT = 720;

function formatTime(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function Recorder() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const playbackUrlRef = useRef<string | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const drawLoopRef = useRef<number | null>(null);
  const canvasTrackRef = useRef<MediaStreamTrack | null>(null);

  const [status, setStatus] = useState<Status>("idle");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const stopDrawing = useCallback(() => {
    if (drawLoopRef.current !== null) cancelAnimationFrame(drawLoopRef.current);
    drawLoopRef.current = null;
    canvasTrackRef.current?.stop();
    canvasTrackRef.current = null;
  }, []);

  const clearPlayback = useCallback(() => {
    if (playbackUrlRef.current) URL.revokeObjectURL(playbackUrlRef.current);
    playbackUrlRef.current = null;
  }, []);

  // Clean up camera, video URL, and any upload when leaving the page.
  useEffect(
    () => () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      stopDrawing();
      stopCamera();
      clearPlayback();
      xhrRef.current?.abort();
    },
    [stopDrawing, stopCamera, clearPlayback],
  );

  // Warn before closing the tab if there's an unsent recording or an upload in progress.
  useEffect(() => {
    const busy = status === "recording" || status === "recorded" || status === "uploading";
    if (!busy) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status]);

  async function startCamera() {
    if (!window.isSecureContext) {
      setError("Recording only works on a secure (https) connection.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser can't record video. Please use a recent version of Chrome, Safari, Edge, or Firefox.");
      return;
    }
    setError("");
    setStatus("starting");
    stopCamera(); // never hold two camera streams at once
    clearPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.removeAttribute("src");
        video.srcObject = stream;
        video.muted = true; // avoid echo while previewing
        video.controls = false;
        await video.play().catch(() => { }); // some browsers reject play() harmlessly
      }
      setStatus("previewing");
    } catch (e) {
      stopCamera();
      setError(cameraErrorMessage(e));
      setStatus("idle");
    }
  }

  // 3-2-1 countdown, then start recording.
  function startCountdown() {
    setError("");
    let left = COUNTDOWN_SECONDS;
    setCountdown(left);
    setStatus("countdown");
    countdownTimerRef.current = setInterval(() => {
      left -= 1;
      setCountdown(left);
      if (left <= 0) {
        cancelCountdown();
        startRecording();
      }
    }, 1000);
  }

  function cancelCountdown() {
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = null;
  }

  function startRecording() {
    const stream = streamRef.current;
    const video = videoRef.current;
    if (!stream || !video) return;
    chunksRef.current = [];

    // Draw each camera frame into a fixed 16:9 canvas, cropping the edges so it always fills.
    const canvas = document.createElement("canvas");
    canvas.width = OUT_WIDTH;
    canvas.height = OUT_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") {
      setError("This browser couldn't start recording. Please try a different browser.");
      setStatus("previewing");
      return;
    }
    const draw = () => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (vw && vh) {
        const scale = Math.max(OUT_WIDTH / vw, OUT_HEIGHT / vh);
        const sw = OUT_WIDTH / scale;
        const sh = OUT_HEIGHT / scale;
        ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, OUT_WIDTH, OUT_HEIGHT);
      }
      drawLoopRef.current = requestAnimationFrame(draw);
    };
    draw();
    const canvasStream = canvas.captureStream(30);
    canvasTrackRef.current = canvasStream.getVideoTracks()[0] ?? null;
    const recordStream = new MediaStream([...canvasStream.getVideoTracks(), ...stream.getAudioTracks()]);

    const mimeType = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(recordStream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
      });
    } catch {
      stopDrawing();
      setError("This browser couldn't start recording. Please try a different browser.");
      setStatus("previewing");
      return;
    }
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const recorded = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "video/webm" });
      stopDrawing();
      stopCamera(); // turn the camera light off while reviewing
      clearPlayback();
      const url = URL.createObjectURL(recorded);
      playbackUrlRef.current = url;
      const video = videoRef.current;
      if (video) {
        video.srcObject = null;
        video.src = url;
        video.muted = false;
        video.controls = true;
      }
      setBlob(recorded);
      setStatus("recorded");
    };
    recorderRef.current = recorder;
    setSeconds(0);
    recorder.start(1000); // collect data every second so nothing is lost if the tab hiccups
    setStatus("recording");
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  // Recording timer (based on real elapsed time) with auto-stop at the limit.
  useEffect(() => {
    if (status !== "recording") return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(Math.min(elapsed, MAX_SECONDS));
      if (elapsed >= MAX_SECONDS) stopRecording();
    }, 250);
    return () => clearInterval(id);
  }, [status]);

  async function reRecord() {
    setBlob(null);
    setProgress(0);
    await startCamera();
  }

  // Upload with XMLHttpRequest because fetch() can't report upload progress.
  function putWithProgress(url: string, body: Blob) {
    return new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open("PUT", url);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`));
      xhr.onerror = () => reject(new Error("Network error while uploading. Check your connection and try again."));
      xhr.onabort = () => reject(new Error("Upload was cancelled."));
      xhr.send(body);
    });
  }

  async function submit() {
    if (!blob) return;
    setError("");
    setProgress(0);
    setStatus("uploading");
    try {
      // 1. Ask our API for a one-time Mux upload URL.
      const res = await fetch("/api/upload", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.uploadUrl) throw new Error(data.error ?? "Upload setup failed. Please try again.");

      // 2. Send the video straight to Mux (not through Vercel).
      await putWithProgress(data.uploadUrl, blob);

      clearPlayback();
      router.push("/thanks");
    } catch (e) {
      // Keep the recording so the family can retry without re-recording.
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
      setStatus("recorded");
    } finally {
      xhrRef.current = null;
    }
  }

  function cancelUpload() {
    xhrRef.current?.abort();
  }

  const live = status === "previewing" || status === "countdown" || status === "recording";
  const remaining = MAX_SECONDS - seconds;
  const btn =
    "rounded-full px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="space-y-4">
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-black">
        <video
          ref={videoRef}
          playsInline
          // Mirror the live preview so it feels like a mirror; the saved video is not mirrored.
          className={`absolute inset-0 h-full w-full object-cover ${live ? "-scale-x-100" : ""}`}
        />

        {(status === "idle" || status === "starting") && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-white/80">
            {status === "starting" ? "Starting camera..." : "Your camera is off."}
          </div>
        )}

        {status === "countdown" && countdown > 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="text-8xl font-bold text-white drop-shadow-lg">{countdown}</span>
          </div>
        )}

        {status === "recording" && (
          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 font-mono text-sm text-white">
            <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" aria-hidden />
            REC {formatTime(seconds)} / {formatTime(MAX_SECONDS)}
          </div>
        )}
      </div>

      {status === "recording" && (
        <div className="h-2 w-full overflow-hidden rounded bg-slate-200" aria-hidden>
          <div
            className={`h-full transition-all ${remaining <= WARN_SECONDS ? "bg-sun" : "bg-coral"}`}
            style={{ width: `${(seconds / MAX_SECONDS) * 100}%` }}
          />
        </div>
      )}

      <div aria-live="polite" className="space-y-1">
        {status === "previewing" && (
          <p className="text-slate-600">
            You have up to {MAX_SECONDS / 60} minutes. Find a quiet, well-lit spot and press Start when you&apos;re
            ready.
          </p>
        )}
        {status === "recording" && remaining <= WARN_SECONDS && (
          <p className="font-medium text-amber-700">{remaining} seconds left</p>
        )}
        {status === "recorded" && !error && (
          <p className="text-slate-600">Watch your video. If you&apos;re happy with it, submit it, or record again.</p>
        )}
        {status === "uploading" && (
          <div className="space-y-2">
            <p>Uploading... {progress}% — please keep this page open.</p>
            <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
              <div className="h-full bg-captain transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {(status === "idle" || status === "starting") && (
          <button onClick={startCamera} disabled={status === "starting"} className={`${btn} bg-captain`}>
            Turn on camera
          </button>
        )}
        {status === "previewing" && (
          <button onClick={startCountdown} className={`${btn} bg-coral`}>
            Start recording
          </button>
        )}
        {status === "countdown" && (
          <button
            onClick={() => {
              cancelCountdown();
              setStatus("previewing");
            }}
            className={`${btn} bg-slate-500`}>
            Cancel
          </button>
        )}
        {status === "recording" && (
          <button onClick={stopRecording} className={`${btn} bg-slate-800`}>
            Stop
          </button>
        )}
        {status === "recorded" && (
          <>
            <button onClick={reRecord} className={`${btn} bg-slate-500`}>
              Record again
            </button>
            <button onClick={submit} className={`${btn} bg-captain`}>
              {error ? "Try submitting again" : "Submit video"}
            </button>
          </>
        )}
        {status === "uploading" && (
          <button onClick={cancelUpload} className={`${btn} bg-slate-500`}>
            Cancel upload
          </button>
        )}
      </div>
    </div>
  );
}
