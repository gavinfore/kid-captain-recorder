import Recorder from "@/components/Recorder";

export default function RecordPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold text-captain sm:text-4xl">Record your message</h1>
        <p className="text-slate-600">Allow camera and microphone access when your browser asks.</p>
      </div>
      <div className="rounded-3xl bg-white p-4 shadow-lg sm:p-6">
        <Recorder />
      </div>
    </section>
  );
}
