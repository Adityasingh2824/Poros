import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/dm-sans";
import "@fontsource/caveat/latin-600.css";
import "./globals.css";
import "./journey.css";
import "./experience.css";
import "./responsive.css";
import "./planner.css";
import "./pass.css";
import "./days.css";

export const metadata: Metadata = {
  title: "Poros — The world is closer than you think.",
  description:
    "Plan a trip from anywhere to anywhere. Explore sample costs, prepare for entry checks and plan your days with Poros.",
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
