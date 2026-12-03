import Link from "next/link";

export default function ThanksPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Thank you!</h1>
      <p className="text-slate-600">Your video was submitted.</p>
      <Link href="/" className="text-blue-700 underline">Back to home</Link>
    </section>
  );
}
