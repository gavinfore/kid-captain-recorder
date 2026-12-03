import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kid Captain Recorder",
  description: "Record a video message for the Scheyer Family Kid Captain Program",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-white text-slate-900">
        <header className="border-b">
          <nav className="mx-auto flex max-w-4xl items-center justify-between p-4">
            <Link href="/" className="font-semibold">Kid Captain Recorder</Link>
            <div className="flex gap-4 text-sm">
              <Link href="/record">Record</Link>
              <Link href="/admin">Admin</Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 p-6">{children}</main>
      </body>
    </html>
  );
}
