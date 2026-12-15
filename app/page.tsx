"use client";
import { TripProvider } from "@/components/TripContext";
import { PorosNavigation } from "@/components/Navigation";
import { Hero } from "@/components/Hero";
import {
  GuidingBoat,
  OceanEnvironment,
  SunsetHarbor,
} from "@/components/Voyage";
import {
  TravelPlanner,
  VisaPreparation,
  PricingCalculator,
  TravelDialog,
} from "@/components/Planner";
import { InteractiveItinerary, TravelCompanion } from "@/components/Adventure";

export default function Home() {
  return (
    <TripProvider>
      <PorosNavigation />
      <main>
        <Hero />
        <OceanEnvironment>
          <TravelPlanner />
          <VisaPreparation />
          <InteractiveItinerary />
          <TravelCompanion />
        </OceanEnvironment>
        <div className="arrival">
          <PricingCalculator />
          <SunsetHarbor />
        </div>
      </main>
      <GuidingBoat />
      <TravelDialog />
    </TripProvider>
  );
}
