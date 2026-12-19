"use client";
import { useEffect, useState } from "react";
import type { Tab } from "./DayBook";

// Lets the companion open part of the day plan and bring it on screen.
export type PlanTarget = "stay" | "add" | "day" | "journal";
const name = "poros-plan";
export function openPlan(target: PlanTarget) {
  window.dispatchEvent(new CustomEvent(name, { detail: target }));
}
export function usePlanTab(id = "itinerary") {
  const state = useState<Tab>("day");
  const [, setTab] = state;
  useEffect(() => {
    const open = (e: Event) => {
      const target = (e as CustomEvent<PlanTarget>).detail;
      setTab(target === "stay" ? "travel" : target === "journal" ? "journal" : "day");
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const form = target === "stay" ? document.getElementById("your-stay") : target === "add" ? document.getElementById("add-stop") : null;
          if (form instanceof HTMLDetailsElement) form.open = true;
          const el = form ?? document.getElementById(id);
          el?.scrollIntoView({ block: form ? "center" : "start" });
          (form?.querySelector<HTMLElement>("select, input") ?? el)?.focus({ preventScroll: true });
        }),
      );
    };
    window.addEventListener(name, open);
    return () => window.removeEventListener(name, open);
  }, [id, setTab]);
  return state;
}
