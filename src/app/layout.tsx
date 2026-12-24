import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { getTheme } from "@/lib/server/theme";

export const metadata: Metadata = {
  title: "Bulletproof Sentinel AI",
  description:
    "Honeypot driven intrusion detection: catch attackers in the act, record what they do, and respond fast.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const theme = await getTheme();
  return (
    <html
      lang="en"
      className={theme === "dark" ? "dark" : undefined}
      style={{ colorScheme: theme }}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-sentinel-bg font-sans text-sentinel-body antialiased">
        {children}
      </body>
    </html>
  );
}
