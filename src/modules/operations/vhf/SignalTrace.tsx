import { useState } from "react";
import type { PanelProps } from "./panel";
import { paths } from "./signalPaths";
import css from "./wiring.module.css";
export function SignalTrace(props: PanelProps) {
  const [shown, set] = useState(false);
  const label = props.lang === "vi" ? "Theo dõi tín hiệu" : "Signal trace";
  const tx = shown ? paths(props).find((l) => l.blocks[0].id === "mic") : null;
  return (
    <div className={css.trace}>
      <button type="button" aria-expanded={shown} onClick={() => set(!shown)}>
        {label}
      </button>
      {tx && (
        <div role="group" aria-label={label}>
          {tx.blocks.map((n) => (
            <span key={n.id} data-state={n.status}>
              {n.title} · {n.value}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
