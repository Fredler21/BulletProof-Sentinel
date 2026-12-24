import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bulletproof Sentinel AI",
  description:
    "Honeypot driven intrusion detection: catch attackers in the act, record what they do, and respond fast.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-sentinel-bg font-sans text-slate-200 antialiased">
        {children}
      </body>
    </html>
  );
}
