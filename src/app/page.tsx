export default function Home() {
  return (
    <section className="intro wrap">
      <h1>Record a message for a Kid Captain</h1>
      <p>Say hello, share a game day memory, or offer a few words of encouragement.</p>
      <ol>
        <li>Check your camera and microphone.</li>
        <li>Record up to two minutes of video.</li>
        <li>Watch it back and choose whether to send it or try again.</li>
      </ol>
      {/* Use a document boundary so browser Back respects the unsent-video warning. */}
      <a className="primary" href="/record">
        Get started
      </a>
    </section>
  );
}
