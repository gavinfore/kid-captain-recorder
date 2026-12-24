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
    <details className="ideas">
      <summary>Need an idea?</summary>
      <div role="group" aria-label="Choose a topic">
        {ideas.map(([topic], i) => (
          <button key={topic} aria-pressed={choice === i} onClick={() => setChoice(i)}>
            {topic}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {choice === null ? "Pick a topic for a recording prompt." : ideas[choice][1]}
      </p>
    </details>
  );
}
