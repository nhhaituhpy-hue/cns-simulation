"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useScenarioExamSnapshot } from "@/components/scenario-exams/scenario-exam-snapshot-context";
import { Dme1119aConfigPersistence } from "@/components/simulator/simulator-config-persistence";

export function Dme1119aRouteSession({ children, expectedOwner }: { children: ReactNode; expectedOwner?: string }) {
  const isPmdt = usePathname() === "/simulator/dme-1119a";
  const searchParams = useSearchParams();
  const examSnapshot = useScenarioExamSnapshot();
  const practiceRequested = isPmdt && searchParams?.get("review") === "1" && Boolean(searchParams.get("scenarioId")?.trim());
  if (examSnapshot || practiceRequested) return children;

  return (
    <Dme1119aConfigPersistence startFreshSession expectedOwner={expectedOwner} allowWrites={isPmdt}>
      {children}
    </Dme1119aConfigPersistence>
  );
}
