"use client";

import { useRef } from "react";

export default function Help() {
  const tips = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="help" onClick={() => tips.current?.showModal()}>
        <span aria-hidden="true">?</span> Recording tips
      </button>
      <dialog ref={tips} aria-labelledby="tips">
        <h2 id="tips">Recording tips</h2>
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
          <button className="primary">Got it</button>
        </form>
      </dialog>
    </>
  );
}
