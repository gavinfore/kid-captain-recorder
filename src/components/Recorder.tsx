"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import CheerIdeas from "./CheerIdeas";
import { uploadVideo } from "./upload";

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
  const uploadRef = useRef<AbortController | null>(null);
  const cameraRequest = useRef(0);
  const reviewRef = useRef<HTMLVideoElement>(null);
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
    if (videoRef.current) videoRef.current.srcObject = null;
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
      cameraRequest.current++;
      const active = recorderRef.current;
      recorderRef.current = null;
      if (active?.state === "recording") active.stop();
      stopDrawing();
      stopCamera();
      clearPlayback();
      uploadRef.current?.abort();
      uploadRef.current = null;
    },
    [stopDrawing, stopCamera, clearPlayback],
  );

  // Warn before closing the tab if there's an unsent recording or an upload in progress.
  useEffect(() => {
    const busy = status === "recording" || !!blob;
    if (!busy) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status, blob]);

  // A background tab can freeze canvas frames while the microphone keeps recording.
  useEffect(() => {
    function handleVisibility() {
      if (!document.hidden) return;
      if (status === "recording") {
        stopRecording();
        setError("Recording stopped when you left the tab. Check your video before sending.");
      } else if (status === "countdown" || status === "starting" || status === "previewing") {
        cameraRequest.current++;
        cancelCountdown();
        stopCamera();
        setStatus(blob ? "recorded" : "idle");
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [status, blob, stopCamera]);

  function returnToTake() {
    cameraRequest.current++;
    cancelCountdown();
    stopCamera();
    setStatus(blob ? "recorded" : "idle");
  }

  async function startCamera() {
    if (!window.isSecureContext) {
      setError("Recording only works on a secure (https) connection.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(
        "This browser can't record video. Please use a recent version of Chrome, Safari, Edge, or Firefox.",
      );
      return;
    }
    setError("");
    setStatus("starting");
    stopCamera(); // never hold two camera streams at once
    reviewRef.current?.pause();
    const request = ++cameraRequest.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const video = videoRef.current;
      if (!video || request !== cameraRequest.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (stream !== streamRef.current) return;
          setError("Camera or microphone disconnected. Check your devices and try again.");
          if (recorderRef.current) stopRecording();
          else returnToTake();
        };
      }
      video.srcObject = stream;
      await video.play();
      if (request === cameraRequest.current) setStatus("previewing");
    } catch (e) {
      if (request !== cameraRequest.current) return;
      returnToTake();
      setError(cameraErrorMessage(e));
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
        try {
          startRecording();
        } catch {
          recorderRef.current = null;
          stopDrawing();
          returnToTake();
          setError("Recording could not start. Please try again in another browser.");
        }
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
    const recorder = new MediaRecorder(recordStream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
    recorder.onerror = () => {
      if (recorder !== recorderRef.current) return;
      recorderRef.current = null;
      stopDrawing();
      returnToTake();
      setError("Recording was interrupted. Please try again.");
    };
    recorder.ondataavailable = (e) => {
      if (recorder === recorderRef.current && e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      if (recorder !== recorderRef.current) return;
      recorderRef.current = null;
      const recorded = new Blob(chunksRef.current, {
        type: recorder.mimeType || mimeType || "video/webm",
      });
      stopDrawing();
      stopCamera(); // turn the camera light off while reviewing
      chunksRef.current = [];
      if (!recorded.size) {
        setError("No video was captured. Try recording again.");
        setStatus(blob ? "recorded" : "idle");
        return;
      }
      clearPlayback();
      const url = URL.createObjectURL(recorded);
      playbackUrlRef.current = url;
      if (reviewRef.current) reviewRef.current.src = url;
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

  async function submit() {
    if (!blob || uploadRef.current) return;
    reviewRef.current?.pause();
    const controller = new AbortController();
    uploadRef.current = controller;
    setError("");
    setProgress(0);
    setStatus("uploading");
    try {
      await uploadVideo(blob, controller.signal, setProgress);
      if (controller !== uploadRef.current) return;
      router.replace("/thanks");
    } catch {
      if (controller !== uploadRef.current) return;
      setError(
        controller.signal.aborted
          ? "Upload canceled. Your video is still here."
          : "We couldn’t confirm your upload. Keep this page open to retry with the same video.",
      );
      setStatus("recorded");
    } finally {
      if (controller === uploadRef.current) uploadRef.current = null;
    }
  }

  const review = status === "recorded" || status === "uploading";
  const off = status === "idle" || status === "starting";
  const remaining = MAX_SECONDS - seconds;
  const step = review ? 3 : off ? 1 : 2;
  const guidance = {
    idle: "Allow camera and microphone access to see a preview. Recording starts only when you’re ready.",
    starting: "Choose Allow in your browser to turn on the camera and microphone.",
    previewing:
      "Center yourself in the frame. You'll get a three-second countdown before recording starts.",
    countdown: "Look at the camera and get ready to cheer!",
    recording: "Keep this tab open and in view. Your recording will stop automatically at two minutes.",
    recorded:
      "Watch your video and check the sound. Leave out names, contact information and medical details.",
    uploading: "Keep this page open until the program receives your video.",
  };

  return (
    <section className="studio wrap">
      <ol className="tracker" aria-label="Recording steps">
        {["Get ready", "Record", "Review & send"].map((label, i) => (
          <li key={label} aria-current={step === i + 1 ? "step" : undefined}>
            <b>{i < step - 1 ? "✓" : i + 1}</b> {label}
          </li>
        ))}
      </ol>
      <div className="stage">
        <div className="screen">
          <video ref={videoRef} playsInline muted hidden={review} aria-label="Camera preview" />
          <video ref={reviewRef} playsInline controls hidden={!review} aria-label="Recorded video" />
          {off && (
            <div className="off">
              <svg
                width="54"
                height="54"
                viewBox="0 0 48 48"
                stroke="currentColor"
                strokeWidth="3"
                fill="none"
                aria-hidden="true"
              >
                <rect x="3" y="10" width="28" height="28" rx="6" />
                <path d="M31 20l13 -8v24l-13 -8Z" />
              </svg>
              {status === "idle" ? "Camera off" : "Waiting for permission…"}
            </div>
          )}
          {status === "countdown" && (
            <strong className="count" aria-live="assertive">
              {countdown}
            </strong>
          )}
          {status === "recording" && (
            <div className="timer">● REC &nbsp; {formatTime(seconds)} / 2:00</div>
          )}
        </div>
        <div className="panel">
          <h1 aria-live="polite">
            {off
              ? "Get ready"
              : review
                ? status === "uploading"
                  ? "Sending…"
                  : "Your replay"
                : status === "recording"
                  ? "Recording"
                  : "Your cheer"}
          </h1>
          <p>{guidance[status]}</p>
          {status === "recording" && remaining <= WARN_SECONDS && (
            <b role="status">{remaining} seconds left</b>
          )}
          {status === "uploading" && (
            <div role="status">
              <progress max="100" value={progress} aria-label="Upload progress" />
              {progress === 100 ? "Confirming upload…" : progress + "% uploaded"}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="controls">
            {status === "idle" && (
              <button className="primary" onClick={startCamera}>
                Turn on camera
              </button>
            )}
            {status === "starting" && <button onClick={returnToTake}>Cancel</button>}
            {status === "previewing" && (
              <>
                <button className="primary" onClick={startCountdown}>
                  Start recording
                </button>
                <button className="secondary" onClick={returnToTake}>
                  {blob ? "Keep previous take" : "Turn off camera"}
                </button>
              </>
            )}
            {status === "countdown" && (
              <button
                onClick={() => {
                  cancelCountdown();
                  setStatus("previewing");
                }}
              >
                Cancel countdown
              </button>
            )}
            {status === "recording" && (
              <button className="primary stop" onClick={stopRecording}>
                Stop recording
              </button>
            )}
            {status === "recorded" && (
              <>
                <button className="primary" onClick={submit}>
                  Send video
                </button>
                <button className="secondary" onClick={startCamera}>
                  Record again
                </button>
              </>
            )}
            {status === "uploading" && (
              <button onClick={() => uploadRef.current?.abort()}>Cancel upload</button>
            )}
          </div>
          {(off || status === "previewing") && (
            <small>Nothing is uploaded until you choose Send video.</small>
          )}
          {(off || status === "previewing") && <CheerIdeas />}
        </div>
      </div>
    </section>
  );
}
