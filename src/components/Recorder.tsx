"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import CheerIdeas from "./CheerIdeas";
import { checkVideo } from "./checkVideo";
import MicLevel from "./MicLevel";
import { uploadVideo, type UploadSession } from "./upload";

type Facing = "user" | "environment";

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
  const fileInput = useRef<HTMLInputElement>(null);
  const validation = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const session = useRef<UploadSession>({ confirmed: 0 });
  const retakeRef = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("user");
  const [canSwitch, setCanSwitch] = useState(false);
  const [offline, setOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [download, setDownload] = useState("");
  const cameraRequest = useRef(0);
  const reviewRef = useRef<HTMLVideoElement>(null);
  const drawLoopRef = useRef<number | null>(null);
  const canvasTrackRef = useRef<MediaStreamTrack | null>(null);

  const [recordingPortrait, setRecordingPortrait] = useState(false);
  const [reviewPortrait, setReviewPortrait] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [blob, setBlob] = useState<Blob | null>(null);
  const imported = !!blob && blob instanceof File;
  const [seconds, setSeconds] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setPreview(null);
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
      validation.current?.abort();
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

  async function startCamera(target: Facing = facing, switching = false) {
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
        video: {
          facingMode: switching ? { exact: target } : { ideal: target },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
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
      if (request !== cameraRequest.current) return;
      const actual = stream.getVideoTracks()[0].getSettings().facingMode;
      setFacing(actual === "environment" || actual === "user" ? actual : target);
      setPreview(stream);
      setStatus("previewing");
      setCanSwitch(false);
      navigator.mediaDevices
        .enumerateDevices?.()
        .then((devices) => {
          if (stream === streamRef.current) {
            setCanSwitch(devices.filter((device) => device.kind === "videoinput").length > 1);
          }
        })
        .catch(() => {});
    } catch (e) {
      if (request !== cameraRequest.current) return;
      if (switching && !(e instanceof DOMException && e.name === "NotAllowedError")) {
        await startCamera(facing);
        if (request + 1 === cameraRequest.current && streamRef.current) {
          setError("Couldn’t switch cameras. Your previous camera is back on.");
        }
        return;
      }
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

    // Read the visible frame when the countdown ends. Keep this canvas size
    // for the whole take, even when Safari changes the camera dimensions.
    const portrait = video.clientHeight > video.clientWidth;
    const width = portrait ? 720 : 1280;
    const height = portrait ? 960 : 720;
    setRecordingPortrait(portrait);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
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
        const scale = Math.max(width / vw, height / vh);
        const sw = width / scale;
        const sh = height / scale;
        ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, width, height);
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
      reviewTake(recorded, portrait);
    };
    recorderRef.current = recorder;
    setSeconds(0);
    recorder.start(1000); // collect data every second so nothing is lost if the tab hiccups
    setStatus("recording");
  }

  function reviewTake(recorded: Blob, portrait = false) {
    setReviewPortrait(portrait);
    clearPlayback();
    const url = URL.createObjectURL(recorded);
    playbackUrlRef.current = url;
    if (reviewRef.current) reviewRef.current.src = url;
    setDownload(url);
    session.current = { confirmed: 0 };
    setProgress(0);
    setBlob(recorded);
    setStatus("recorded");
  }

  async function chooseVideo(file: File) {
    const controller = new AbortController();
    validation.current = controller;
    setChecking(true);
    setError("");
    reviewRef.current?.pause();
    try {
      await checkVideo(file, MAX_SECONDS, controller.signal);
      if (!controller.signal.aborted) reviewTake(file);
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          (cause instanceof Error ? cause.message : "Choose a different video.") +
            (blob ? " Your previous video is still selected." : ""),
        );
    } finally {
      if (!controller.signal.aborted) setChecking(false);
      validation.current = null;
    }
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
    if (!blob || uploadRef.current || !navigator.onLine) return;
    reviewRef.current?.pause();
    const controller = new AbortController();
    uploadRef.current = controller;
    setError("");
    setRetrying(false);
    setProgress(Math.floor((100 * session.current.confirmed) / blob.size));
    setStatus("uploading");
    try {
      await uploadVideo(blob, session.current, controller.signal, setProgress, setRetrying);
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
  const frame = review
    ? reviewPortrait
      ? "portrait"
      : "wide"
    : status === "recording"
      ? recordingPortrait
        ? "portrait"
        : "wide"
      : status === "previewing" || status === "countdown"
        ? "auto"
        : "wide";
  const remaining = MAX_SECONDS - seconds;
  const btn =
    "rounded-full px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="space-y-4">
      <div
        data-frame={frame}
        className="camera-frame relative mx-auto overflow-hidden rounded-2xl bg-black"
      >
        <video
          ref={videoRef}
          muted
          playsInline
          hidden={review}
          aria-label="Camera preview"
          className={`absolute inset-0 h-full w-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
        />
        <video
          ref={reviewRef}
          playsInline
          controls
          hidden={!review}
          aria-label="Recorded video"
          onLoadedMetadata={({ currentTarget }) => {
            if (imported) setReviewPortrait(currentTarget.videoHeight > currentTarget.videoWidth);
          }}
          className="absolute inset-0 h-full w-full object-contain"
        />

        {(status === "idle" || status === "starting") && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-white/80">
            {status === "starting" ? "Starting camera..." : "Your camera is off."}
          </div>
        )}

        {status === "countdown" && countdown > 0 && (
          <div
            aria-live="assertive"
            className="absolute inset-0 flex items-center justify-center bg-black/30"
          >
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

      {preview && <MicLevel stream={preview} />}
      {offline && (
        <p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-900">
          {status === "uploading"
            ? "You’re offline. Keep this tab open. Upload will resume when you reconnect."
            : "You’re offline. You can still record or choose a video. Reconnect to submit."}
        </p>
      )}
      <div aria-live="polite" className="space-y-1">
        {status === "previewing" && (
          <p className="text-slate-600">
            You have up to {MAX_SECONDS / 60} minutes. Find a quiet, well-lit spot and press Start when
            you&apos;re ready.
          </p>
        )}
        {status === "recording" && remaining <= WARN_SECONDS && (
          <p className="font-medium text-amber-700">{remaining} seconds left</p>
        )}
        {status === "recorded" && !error && (
          <p className="text-slate-600">
            {imported ? (
              "Check your video and sound before submitting."
            ) : (
              <>Watch your video. If you&apos;re happy with it, submit it, or record again.</>
            )}
          </p>
        )}
        {status === "uploading" && (
          <div className="space-y-2">
            <p>
              {offline
                ? "Upload paused"
                : retrying
                  ? "Checking upload progress…"
                  : progress === 100
                    ? "Confirming upload…"
                    : `Uploading… ${progress}%`}{" "}
              Please keep this page open.
            </p>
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

      <input
        type="file"
        ref={fileInput}
        hidden
        aria-label="Video file"
        accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void chooseVideo(file);
        }}
      />
      {checking && (
        <p role="status" className="text-center">
          Checking video length and sound…
        </p>
      )}
      <fieldset disabled={checking} className="flex min-w-0 flex-wrap justify-center gap-3">
        {(status === "idle" || status === "starting") && (
          <button
            onClick={() => startCamera()}
            disabled={status === "starting"}
            className={`${btn} bg-captain`}
          >
            Turn on camera
          </button>
        )}
        {(status === "idle" || (status === "recorded" && imported)) && (
          <button
            onClick={() => fileInput.current?.click()}
            className="rounded-full border border-captain px-6 py-3 font-semibold text-captain hover:bg-sand disabled:opacity-50"
          >
            {imported ? "Choose another video" : "Upload existing video"}
          </button>
        )}
        {status === "starting" && (
          <button onClick={returnToTake} className={`${btn} bg-slate-600`}>
            Cancel
          </button>
        )}
        {status === "previewing" && (
          <>
            <button onClick={startCountdown} className={`${btn} bg-coral`}>
              Start recording
            </button>
            {canSwitch && (
              <button
                onClick={() => startCamera(facing === "user" ? "environment" : "user", true)}
                className={`${btn} bg-captain`}
              >
                Switch camera
              </button>
            )}
            <button onClick={returnToTake} className={`${btn} bg-slate-600`}>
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
            className={`${btn} bg-slate-500`}
          >
            Cancel countdown
          </button>
        )}
        {status === "recording" && (
          <button onClick={stopRecording} className={`${btn} bg-slate-800`}>
            Stop recording
          </button>
        )}
        {status === "recorded" && (
          <>
            <button
              onClick={() => {
                reviewRef.current?.pause();
                retakeRef.current?.showModal();
              }}
              className={`${btn} bg-slate-500`}
            >
              {imported ? "Record instead" : "Record again"}
            </button>
            {!imported && (
              <a
                className="rounded-full border border-captain px-6 py-3 font-semibold text-captain hover:bg-sand"
                href={download}
                download={`kid-captain.${blob?.type.startsWith("video/mp4") ? "mp4" : "webm"}`}
              >
                Download recording
              </a>
            )}
            <button disabled={offline} onClick={submit} className={`${btn} bg-captain`}>
              Submit video
            </button>
          </>
        )}
        {status === "uploading" && (
          <button onClick={() => uploadRef.current?.abort()} className={`${btn} bg-slate-500`}>
            Cancel upload
          </button>
        )}
      </fieldset>
      {(status === "idle" || (status === "recorded" && imported)) && (
        <p className="text-center text-sm text-slate-600">
          MP4, MOV or WebM with sound · Up to 2 minutes · 500 MB max
        </p>
      )}
      <dialog
        ref={retakeRef}
        aria-labelledby="retake-title"
        aria-describedby="retake-info"
        className="m-auto w-[90%] max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-lg backdrop:bg-black/50"
      >
        <h2 id="retake-title" className="text-xl font-bold text-captain">
          Record another take?
        </h2>
        <p id="retake-info">
          {imported ? (
            "Your selected file will stay on your device. You can return to it until you finish a new recording."
          ) : (
            <>
              Your current video will be replaced when you finish a new recording. Download it first if
              you want to keep both.
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-3">
          <button className={`${btn} bg-captain`} onClick={() => retakeRef.current?.close()}>
            Keep video
          </button>
          <button
            className={`${btn} bg-slate-600`}
            onClick={() => {
              retakeRef.current?.close();
              void startCamera();
            }}
          >
            Start retake
          </button>
        </div>
      </dialog>
      {(status === "idle" || status === "starting" || status === "previewing") && (
        <>
          <p className="text-center text-sm text-slate-600">
            Nothing is uploaded until you choose Submit video.
          </p>
          <CheerIdeas />
        </>
      )}
    </div>
  );
}
