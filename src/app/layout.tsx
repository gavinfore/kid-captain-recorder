import type { Metadata } from "next";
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
