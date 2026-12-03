import Recorder from "@/components/Recorder";

export default function RecordPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Record your message</h1>
      <p className="text-slate-600">Allow camera and microphone access when your browser asks.</p>
      <Recorder />
    </section>
  );
}
