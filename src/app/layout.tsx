import type { Metadata } from "next";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "./globals.css";
import Help from "@/components/Help";

export const metadata: Metadata = {
  title: "Kid Captain | Video messages",
  description: "Record a video cheer for the Scheyer Family Kid Captain Program.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <header className="wrap">
          {/* A full navigation lets beforeunload protect an unsent video. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="brand" href="/" aria-label="Kid Captain home">
            <svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true">
              <circle cx="22" cy="22" r="21" fill="currentColor" />
              <path fill="#ffd347" d="M22 5l4 12h13l-10 7 4 13 -11 -8 -11 8 4 -13 -10 -7h13Z" />
            </svg>
            Kid Captain
          </a>
          <Help />
        </header>
        <main>{children}</main>
        <footer className="wrap">Scheyer Family Kid Captain Program</footer>
      </body>
    </html>
  );
}
