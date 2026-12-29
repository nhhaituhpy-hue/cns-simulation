import { useLayoutEffect, useRef } from "react";
import type { State } from "./engine";
import { attached, ends } from "./cables";
import css from "./rear.module.css";

// Project endpoints from the actual jacks. No engine state is stored in the overlay.
const cords = [
  ["txDc", "#332c28"],
  ["rem", "#417e98"],
  ["link", "#a86b2b"],
  ["rxAnt", "#242b31"],
] as const;
export function Cords({
  state,
  take,
  held,
}: {
  state: State;
  take: (key: string) => void;
  held?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const signature = cords
    .map(([k]) =>
      ends(state, k)
        .map((e) => Number(attached(state, k, e)))
        .join(""),
    )
    .join("/");
  useLayoutEffect(() => {
    const svg = ref.current,
      root = svg?.parentElement;
    if (!svg || !root) return;
    function draw() {
      const frame = root!.getBoundingClientRect();
      if (!frame.width) return;
      for (const [key] of cords) {
        const group = svg!.querySelector(`[data-cable="${key}"]`);
        if (!group) continue;
        const plugs = [
          ...root!.querySelectorAll<HTMLElement>(`[data-socket="${key}"]`),
        ].map((el) => {
          const box = el.getBoundingClientRect();
          return {
            x: box.x - frame.x + box.width * 0.5,
            y: box.y - frame.y + box.height * 0.53,
            connected: el.ariaPressed === "true",
          };
        });
        if (plugs.length !== 2) continue;
        const [a, b] = plugs;
        let path = "";
        const both = a.connected && b.connected;
        const top = key === "txDc" || key === "rxAnt";
        const lane = top
          ? key === "txDc"
            ? 23
            : 9
          : frame.height - (key === "rem" ? 16 : 33);
        const ax = a.x + (key === "txDc" ? 38 : key === "rxAnt" ? -48 : -46);
        const bx =
          b.x +
          (key === "txDc"
            ? 61
            : key === "link"
              ? 36
              : key === "rxAnt"
                ? 50
                : -80);
        const start = a.connected
          ? `M${a.x} ${a.y} Q${ax} ${a.y} ${ax} ${a.y + (top ? -28 : 28)} L${ax} ${lane + (top ? 24 : -24)} Q${ax} ${lane} ${ax + 24} ${lane}`
          : `M${ax + 16} ${lane}`;
        const end = b.connected
          ? `L${bx - 24} ${lane} Q${bx} ${lane} ${bx} ${lane + (top ? 24 : -24)} L${bx} ${b.y + (top ? -28 : 28)} Q${bx} ${b.y} ${b.x} ${b.y}`
          : `L${bx - 16} ${lane}`;
        path = start + " " + end;
        if (!both)
          group
            .querySelector("g")
            ?.setAttribute(
              "transform",
              `translate(${a.connected ? bx - 16 : ax + 16} ${lane}) rotate(${a.connected ? 90 : -90})`,
            );
        group
          .querySelectorAll("path")
          .forEach((line) => line.setAttribute("d", path));
      }
    }
    draw();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(draw);
    observer.observe(root);
    return () => observer.disconnect();
  }, [signature]);
  return (
    <svg ref={ref} className={css.wires} aria-hidden="true">
      {cords.map(([key, color]) => {
        const pins = ends(state, key);
        if (pins.length !== 2) return null;
        const n = pins.filter((e) => attached(state, key, e)).length;
        return n > 0 ? (
          <g
            key={key}
            data-cable={key}
            data-seated={n}
            fill="none"
            strokeLinecap="round"
          >
            <path stroke="#070b0e" strokeWidth="11" />
            <path stroke={color} strokeWidth="8" />
            <path
              stroke="#ffffff42"
              strokeWidth="2"
              transform="translate(-1,-2)"
            />
            {n === 1 && (
              <g
                data-loose={key}
                data-held={held === key}
                onClick={() => take(key)}
              >
                <rect
                  x="-22"
                  y="-24"
                  width="44"
                  height="44"
                  fill="transparent"
                />
                <rect
                  x="-8"
                  y="-20"
                  width="16"
                  height="14"
                  fill="#cad3db"
                  stroke="#333"
                />
                <rect
                  x="-10"
                  y="-10"
                  width="20"
                  height="21"
                  rx="3"
                  stroke="#07080a"
                  fill={color}
                />
              </g>
            )}
          </g>
        ) : null;
      })}
    </svg>
  );
}
