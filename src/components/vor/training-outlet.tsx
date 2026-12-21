"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const Outlet = createContext<HTMLDivElement | null>(null);

// Keep each mounted simulator's training content outside its equipment window.
export function TrainingOutlet({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <Outlet.Provider value={target}>
      {children}
      <div className="dvor1150a-training-extra" ref={setTarget} />
    </Outlet.Provider>
  );
}

export function TrainingContent({ children }: { children: ReactNode }) {
  const target = useContext(Outlet);
  return target ? createPortal(children, target) : null;
}
