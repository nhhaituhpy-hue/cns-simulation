import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

function isHoldKey(key: string) {
  return key === " " || key === "Enter";
}

export function useLcuLampTest(powered: boolean, setHeld: (held: boolean) => void) {
  const hold = useRef<{ pointerId: number } | { key: string } | null>(null);
  const release = useCallback(() => {
    if (!hold.current) return;
    hold.current = null;
    setHeld(false);
  }, [setHeld]);

  useEffect(() => {
    if (!powered) return;
    const releasePointer = (event: globalThis.PointerEvent) => {
      const active = hold.current;
      if (active && "pointerId" in active && active.pointerId === event.pointerId) release();
    };
    const releaseKey = (event: globalThis.KeyboardEvent) => {
      const active = hold.current;
      if (active && "key" in active && active.key === event.key) {
        event.preventDefault();
        release();
      }
    };
    const releaseWhenHidden = () => { if (document.hidden) release(); };

    window.addEventListener("pointerup", releasePointer, true);
    window.addEventListener("pointercancel", releasePointer, true);
    window.addEventListener("keyup", releaseKey, true);
    window.addEventListener("blur", release);
    window.addEventListener("pagehide", release);
    document.addEventListener("visibilitychange", releaseWhenHidden);
    return () => {
      window.removeEventListener("pointerup", releasePointer, true);
      window.removeEventListener("pointercancel", releasePointer, true);
      window.removeEventListener("keyup", releaseKey, true);
      window.removeEventListener("blur", release);
      window.removeEventListener("pagehide", release);
      document.removeEventListener("visibilitychange", releaseWhenHidden);
      release();
    };
  }, [powered, release]);

  return {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (!powered || hold.current || event.button !== 0 || event.isPrimary === false) return;
      hold.current = { pointerId: event.pointerId };
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Global release handlers also cover pointers that could not be captured.
      }
      setHeld(true);
    },
    onLostPointerCapture(event: PointerEvent<HTMLButtonElement>) {
      const active = hold.current;
      if (active && "pointerId" in active && active.pointerId === event.pointerId) release();
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (!powered || !isHoldKey(event.key)) return;
      event.preventDefault();
      if (event.repeat || hold.current) return;
      hold.current = { key: event.key };
      setHeld(true);
    },
    onBlur: release,
  };
}

function alarmGain(volume: number) {
  return volume / 1000; // Limit full-scale output to 10%.
}

export function useLcuAlarmAudio(powered: boolean, shouldSound: boolean, volume: number) {
  const context = useRef<AudioContext | null>(null);
  const gain = useRef<GainNode | null>(null);
  const active = powered && shouldSound && volume > 0;

  const resume = useCallback(() => {
    try {
      if (!context.current && window.AudioContext) context.current = new AudioContext();
      const audio = context.current;
      if (audio && audio.state !== "running") void audio.resume().catch(() => {});
      return audio;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!powered) return;
    // Unlock on a user gesture even if the first fault has not happened yet.
    // Retry on later gestures if the browser blocked the initial resume.
    window.addEventListener("pointerup", resume, true);
    window.addEventListener("keydown", resume, true);
    return () => {
      window.removeEventListener("pointerup", resume, true);
      window.removeEventListener("keydown", resume, true);
      const audio = context.current;
      context.current = null;
      if (audio && audio.state !== "closed") void audio.close().catch(() => {});
    };
  }, [powered, resume]);

  useEffect(() => {
    if (!active) return;
    const audio = resume();
    if (!audio) return;
    const buzzer = audio.createOscillator();
    const level = audio.createGain();
    gain.current = level;
    buzzer.frequency.value = 1000;
    level.gain.value = 0;
    buzzer.connect(level);
    level.connect(audio.destination);
    buzzer.start();
    return () => {
      gain.current = null;
      buzzer.stop();
      buzzer.disconnect();
      level.disconnect();
    };
  }, [active, resume]);

  useEffect(() => {
    if (active && gain.current) gain.current.gain.value = alarmGain(volume);
  }, [active, volume]);
}
