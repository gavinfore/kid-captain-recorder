"use client";

import { useState } from "react";

// Local inspiration only. No interest data is attached to a video.
const ideas = [
  ["Sports", "What’s your favorite game day tradition? Teach the captain a cheer."],
  ["Music", "What song gets you excited before a big moment? Tell them why."],
  ["Animals", "Share a funny pet story or describe your dream team mascot."],
  ["Games", "What game would you play together? Explain your favorite move."],
  ["Art", "Imagine a team logo. What colors and shapes would you pick?"],
];

export default function CheerIdeas() {
  const [choice, setChoice] = useState<number | null>(null);
  return (
    <details className="rounded-2xl bg-sand px-4 py-2 text-slate-700">
      <summary className="cursor-pointer py-2 font-semibold text-captain">Need an idea?</summary>
      <div className="flex flex-wrap gap-2 py-2" role="group" aria-label="Choose a topic">
        {ideas.map(([topic], i) => (
          <button
            className="cursor-pointer rounded-full border border-captain bg-white px-4 py-2 font-medium text-captain aria-pressed:bg-captain aria-pressed:text-white"
            key={topic}
            aria-pressed={choice === i}
            onClick={() => setChoice(i)}
          >
            {topic}
          </button>
        ))}
      </div>
      <p className="pb-2 pt-1" aria-live="polite">
        {choice === null ? "Pick a topic for a recording prompt." : ideas[choice][1]}
      </p>
    </details>
  );
}
