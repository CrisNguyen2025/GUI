import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Codex Queue Dashboard",
  description: "Local queue dashboard for Codex CLI tasks"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
