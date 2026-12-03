"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Status = "idle" | "previewing" | "recording" | "recorded" | "uploading" | "error";

// Pick a format the current browser can record (Safari prefers mp4, Chrome webm).
function pickMimeType() {
  const options = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
  return options.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

const MAX_SECONDS = 120; // TODO: confirm max length with Ryan

export default function Recorder() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [status, setStatus] = useState<Status>("idle");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");

  // Stop the camera when leaving the page.
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  // Recording timer with auto-stop.
  useEffect(() => {
    if (status !== "recording") return;
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) recorderRef.current?.stop();
        return s + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        videoRef.current.controls = false;
        await videoRef.current.play();
      }
      setStatus("previewing");
    } catch {
      setError("Could not access camera or microphone. Check browser permissions.");
      setStatus("error");
    }
  }

  function startRecording() {
    if (!streamRef.current) return;
    chunksRef.current = [];
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(streamRef.current, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    recorder.onstop = () => {
      const recorded = new Blob(chunksRef.current, { type: recorder.mimeType });
      setBlob(recorded);
      if (videoRef.current) {
        videoRef.current.srcObject = null;
        videoRef.current.src = URL.createObjectURL(recorded);
        videoRef.current.muted = false;
        videoRef.current.controls = true;
      }
      setStatus("recorded");
    };
    recorderRef.current = recorder;
    setSeconds(0);
    recorder.start();
    setStatus("recording");
  }

  function stopRecording() {
    recorderRef.current?.stop();
  }

  async function reRecord() {
    setBlob(null);
    if (videoRef.current) videoRef.current.removeAttribute("src");
    await startCamera();
  }

  async function submit() {
    if (!blob) return;
    setStatus("uploading");
    try {
      // 1. Ask our API for a one-time Mux upload URL.
      const res = await fetch("/api/upload", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload setup failed");

      // 2. Send the video straight to Mux (not through Vercel).
      const put = await fetch(data.uploadUrl, { method: "PUT", body: blob });
      if (!put.ok) throw new Error("Upload to Mux failed");

      streamRef.current?.getTracks().forEach((t) => t.stop());
      router.push("/thanks");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
      setStatus("error");
    }
  }

  const btn = "rounded px-4 py-2 font-medium text-white disabled:opacity-50";

  return (
    <div className="space-y-4">
      <video ref={videoRef} playsInline className="aspect-video w-full rounded bg-black" />

      {status === "recording" && (
        <p className="font-mono text-red-600">● Recording {seconds}s / {MAX_SECONDS}s</p>
      )}
      {error && <p className="text-red-600">{error}</p>}

      <div className="flex flex-wrap gap-3">
        {(status === "idle" || status === "error") && (
          <button onClick={startCamera} className={`${btn} bg-slate-800`}>Turn on camera</button>
        )}
        {status === "previewing" && (
          <button onClick={startRecording} className={`${btn} bg-red-600`}>Start recording</button>
        )}
        {status === "recording" && (
          <button onClick={stopRecording} className={`${btn} bg-slate-800`}>Stop</button>
        )}
        {status === "recorded" && (
          <>
            <button onClick={reRecord} className={`${btn} bg-slate-500`}>Re-record</button>
            <button onClick={submit} className={`${btn} bg-blue-700`}>Submit</button>
          </>
        )}
        {status === "uploading" && <p>Uploading...</p>}
      </div>
    </div>
  );
}
