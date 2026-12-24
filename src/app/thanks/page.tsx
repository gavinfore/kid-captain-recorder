import Link from "next/link";

export default function ThanksPage() {
  return (
    <section className="mx-auto max-w-lg space-y-5 rounded-3xl bg-white p-8 text-center shadow-lg sm:p-10">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sun text-4xl text-captain" aria-hidden>
        ★
      </div>
      <h1 className="text-3xl font-extrabold text-captain">Thank you!</h1>
      <p className="text-lg text-slate-600">Your video was sent. Thanks for sharing your Kid Captain story.</p>
      <Link
        href="/"
        className="inline-block rounded-full bg-captain px-6 py-3 font-semibold text-white transition hover:bg-captain-dark"
      >
        Back to home
      </Link>
    </section>
  );
}
