import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kid Captain Recorder",
  description: "Record a video message for the Scheyer Family Kid Captain Program",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b3d91",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-sand text-slate-900">
        <header className="bg-captain text-white">
          <nav className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
            <Link href="/" className="flex items-center gap-2 text-lg font-bold">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sun text-captain" aria-hidden>
                ★
              </span>
              Kid Captain
            </Link>
            <div className="flex gap-5 text-sm font-medium text-white/85">
              <Link href="/record" className="hover:text-white">
                Record
              </Link>
              <Link href="/admin" className="hover:text-white">
                Admin
              </Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-8 sm:py-12">{children}</main>
        <footer className="py-6 text-center text-xs text-slate-500">Scheyer Family Kid Captain Program</footer>
      </body>
    </html>
  );
}
