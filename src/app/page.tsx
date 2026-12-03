import Link from "next/link";

// Landing page. Pranika's design replaces the placeholder copy and styling.
export default function Home() {
  return (
    <section className="space-y-4">
      <h1 className="text-3xl font-bold">Share your Kid Captain story</h1>
      <p className="text-slate-600">
        Placeholder copy. Explain what the recording is for and who will see it.
      </p>
      <Link
        href="/record"
        className="inline-block rounded bg-blue-700 px-5 py-3 font-medium text-white"
      >
        Start recording
      </Link>
    </section>
  );
}
