import { useEffect } from "react";
import type { Command } from "./engine";

export function useRadioClock(
  dispatch: (command: Command) => void,
  paused = false,
  period = 200,
) {
  useEffect(() => {
    if (paused) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const ms = Math.floor(performance.now() - previous);
      if (ms > 0) {
        previous += ms;
        dispatch({ type: "tick", source: "system", ms });
      }
    }, period);
    return () => window.clearInterval(timer);
  }, [dispatch, paused, period]);
}
