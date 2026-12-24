"use client";

import { useRef } from "react";

export default function Help() {
  const tips = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="cursor-pointer py-2 hover:text-white hover:underline"
        onClick={() => tips.current?.showModal()}
      >
        Recording tips
      </button>
      <dialog
        className="m-auto w-[90%] max-w-md space-y-4 rounded-3xl bg-white p-6 text-left text-base font-normal text-slate-800 shadow-lg backdrop:bg-black/50"
        ref={tips}
        aria-labelledby="tips"
      >
        <h2 className="text-2xl font-bold text-captain" id="tips">
          Recording tips
        </h2>
        <p>
          <b>Find a quiet spot.</b> Face a window or lamp and keep your face in the center of the
          preview.
        </p>
        <p>
          <b>Keep it simple.</b> Share a favorite game day memory or a few words of encouragement. Leave
          out names, contact information and medical details.
        </p>
        <p>
          <b>Camera blocked?</b> Allow the camera and microphone in your browser’s site settings and
          close other video apps.
        </p>
        <form method="dialog">
          <button className="cursor-pointer rounded-full bg-captain px-6 py-3 font-semibold text-white hover:bg-captain-dark">
            Got it
          </button>
        </form>
      </dialog>
    </>
  );
}
