"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import type { PanelProps } from "./panel";

type Input = number | string;
type Props = Pick<PanelProps, "send" | "lang"> & {
  disabled: boolean;
  active: boolean;
  engineFrame?: PanelProps["state"];
};

/** One momentary contact. Neither auto-repeat nor a second finger takes ownership. */
export function RrcPtt({ send, lang, disabled, active, engineFrame }: Props) {
  const owner = useRef<Input | null>(null);
  const dispatch = useRef(send);
  useLayoutEffect(() => {
    dispatch.current = send;
  }, [send]);

  const release = useCallback((input?: Input) => {
    if (owner.current === null || (input !== undefined && input !== owner.current)) return;
    owner.current = null;
    dispatch.current({ type: "release", source: "rrc", unit: "tx" });
  }, []);

  // A rejected press or an engine-driven loss of carrier already left no
  // held contact. Do not mask that event with a second, rejected release.
  useLayoutEffect(() => {
    if (engineFrame && engineFrame.held.rrc === undefined) owner.current = null;
    if (disabled) release();
  }, [engineFrame, disabled, release]);

  useLayoutEffect(() => {
    const stop = () => release();
    const visibility = () => {
      if (document.hidden) stop();
    };
    const pointer = (e: PointerEvent) => release(e.pointerId);
    const keyboard = (e: KeyboardEvent) => release(e.key);
    window.addEventListener("pointerup", pointer, true);
    window.addEventListener("pointercancel", pointer, true);
    window.addEventListener("keyup", keyboard, true);
    window.addEventListener("blur", stop);
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pointerup", pointer, true);
      window.removeEventListener("pointercancel", pointer, true);
      window.removeEventListener("keyup", keyboard, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", visibility);
      stop();
    };
  }, [release]);

  function press(input: Input) {
    if (disabled || owner.current !== null) return;
    owner.current = input;
    send({ type: "press", source: "rrc", unit: "tx" });
  }

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      data-ptt="rrc"
      aria-label={lang==="vi"?"PTT · Nhấn giữ":"PTT · Hold"}
      onPointerDown={(e) => {
        if (e.button !== 0 || owner.current !== null || e.currentTarget.matches(":disabled")) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        press(e.pointerId);
      }}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
      onBlur={() => release()}
      onKeyDown={(e) => {
        if (e.key === "Escape") release();
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (!e.repeat) press(e.key);
      }}
    >
      PTT
    </button>
  );
}
