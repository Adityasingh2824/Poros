import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/dm-sans";
import "@fontsource/caveat/latin-600.css";
import "./globals.css";
import "./journey.css";
import "./experience.css";
import "./responsive.css";

export const metadata: Metadata = {
  title: "Poros — The world is closer than you think.",
  description:
    "Choose a destination, compare trip costs and plan your days with Poros, your personal travel companion.",
};
export const viewport: Viewport = {
  themeColor: "#bdeaff",
  viewportFit: "cover",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
