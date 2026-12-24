"use client";

import { useEffect, useRef, useState } from "react";

export default function MicLevel({ stream }: { stream: MediaStream }) {
  const meter = useRef<HTMLMeterElement>(null);
  const [message, setMessage] = useState("Speak to check your mic");

  useEffect(() => {
    let context: AudioContext | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let disposed = false;
    const unavailable = () => {
      if (!disposed) setMessage("Meter unavailable. Check the sound on replay.");
    };
    try {
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      // Analysis only. Do not route the microphone back to the speakers.
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const track = stream.getAudioTracks()[0];
      let lastSound = performance.now();
      const audio = context;
      void audio.resume().catch(unavailable);
      timer = setInterval(() => {
        if (audio.state !== "running") return unavailable();
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const value of samples) sum += value * value;
        const rms = Math.sqrt(sum / samples.length);
        const muted = !track || !track.enabled || track.muted || track.readyState !== "live";
        if (meter.current) meter.current.value = muted ? 0 : Math.min(1, rms * 6);
        if (muted) setMessage("Microphone muted. Check your input.");
        else if (rms > 0.005) {
          lastSound = performance.now();
          setMessage("Sound detected");
        } else if (performance.now() - lastSound > 3500) {
          setMessage("No sound detected. Try speaking or check your mic.");
        }
      }, 100);
    } catch {
      timer = setTimeout(unavailable, 0);
    }
    return () => {
      disposed = true;
      clearInterval(timer);
      void context?.close().catch(() => {});
    };
  }, [stream]);

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <label className="flex items-center gap-2 font-semibold text-captain">
        Mic <meter ref={meter} aria-label="Microphone level" className="h-5 w-28" min="0" max="1" />
      </label>
      <span role="status">{message}</span>
    </div>
  );
}
