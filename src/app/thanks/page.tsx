import Link from "next/link";
import AllStar from "@/components/AllStar";

export default function ThanksPage() {
  return (
    <section className="hero wrap">
      <div>
        <h1>
          Thank you
          <br />
          <em>for cheering!</em>
        </h1>
        <p>Your video was uploaded to the Kid Captain program. You can close this page now.</p>
        <Link className="primary" href="/">
          Back to home
        </Link>
      </div>
      <AllStar />
    </section>
  );
}
