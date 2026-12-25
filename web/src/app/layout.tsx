import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "RelayOps | Incident simulation",
  description: "A safe, deterministic infrastructure scenario preview.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
