"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const Outlet = createContext<HTMLDivElement | null>(null);

// Keep training-only readbacks outside the equipment window (DVOR 1150A pattern).
export function TrainingOutlet({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  return (
    <Outlet.Provider value={target}>
      {children}
      <div className="dme1119a-training-extra" ref={setTarget} />
    </Outlet.Provider>
  );
}

export function TrainingContent({ children }: { children: ReactNode }) {
  const target = useContext(Outlet);
  return target ? createPortal(children, target) : null;
}
