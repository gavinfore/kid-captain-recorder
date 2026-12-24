import Link from "next/link";

export default function ThanksPage() {
  return (
    <section className="intro wrap">
      <h1>Thank you for your message!</h1>
      <p>Your video was uploaded to the Kid Captain program. You can close this page now.</p>
      <Link className="primary" href="/">
        Back to home
      </Link>
    </section>
  );
}
