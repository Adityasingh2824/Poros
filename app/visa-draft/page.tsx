import type { Metadata } from "next";
import { VisaLab } from "@/components/visa/VisaLab";
import "../visa.css";

export const metadata: Metadata = {
  title: "Sample visa draft (test environment) — Poros",
  description:
    "A fictional two-traveler test of Poros visa draft preparation. No real forms, filing or payments.",
  robots: { index: false },
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { session } = await searchParams;
  return <VisaLab sessionId={session === "b" ? "b" : "a"} />;
}
