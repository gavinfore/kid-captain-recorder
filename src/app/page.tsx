import AllStar from "@/components/AllStar";

export default function Home() {
  return (
    <>
      <section className="hero wrap">
        <div>
          <h1>
            Cheer on a<br />
            <em>Kid Captain!</em>
          </h1>
          <p>
            Send a short video message to a Kid Captain. A quick hello or a game day cheer can make their
            day.
          </p>
          {/* Use a document boundary so browser Back respects the unsent-video warning. */}
          <a className="primary" href="/record">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="1" y="5" width="15" height="14" rx="3" />
              <path d="M18 10l5 -4v12l-5 -4Z" />
            </svg>
            Get started
          </a>
        </div>
        <AllStar />
      </section>
      <section className="band" aria-label="How it works">
        <ol className="wrap steps">
          <li>
            <b>1</b>
            <div>
              <h2>Get ready</h2>Check your camera and mic.
            </div>
          </li>
          <li>
            <b>2</b>
            <div>
              <h2>Record</h2>Take up to two minutes.
            </div>
          </li>
          <li>
            <b>3</b>
            <div>
              <h2>Review &amp; send</h2>Watch it back or try again.
            </div>
          </li>
        </ol>
      </section>
    </>
  );
}
