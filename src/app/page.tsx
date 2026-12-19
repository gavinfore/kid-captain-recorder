import Link from "next/link";

// Landing page. Pranika's design can replace this copy and styling.
const steps = [
  { title: "Turn on your camera", text: "Allow camera and microphone when your browser asks." },
  { title: "Record your message", text: "You have up to 2 minutes. You can record again as many times as you like." },
  { title: "Send it", text: "Watch your video, and press Submit when you're happy with it." },
];

export default function Home() {
  return (
    <section className="space-y-10">
      <div className="space-y-5 rounded-3xl bg-captain px-6 py-10 text-white shadow-lg sm:px-10">
        <p className="inline-block rounded-full bg-sun px-3 py-1 text-sm font-semibold text-captain">Kid Captain</p>
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">Share your Kid Captain story</h1>
        <p className="max-w-xl text-lg text-white/85">
          Placeholder copy. Explain what the recording is for and who will see it.
        </p>
        <Link
          href="/record"
          className="inline-flex items-center gap-2 rounded-full bg-coral px-7 py-4 text-lg font-semibold text-white shadow transition hover:brightness-110"
        >
          <span className="h-3 w-3 rounded-full bg-white" aria-hidden />
          Start recording
        </Link>
      </div>

      <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="rounded-2xl bg-white p-5 shadow-sm">
            <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-sun font-bold text-captain">
              {i + 1}
            </span>
            <h2 className="font-bold text-captain">{s.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
