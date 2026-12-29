import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AudioMonitor } from "@/modules/operations/vhf/AudioMonitor";
it("asks only on mic request and keeps the tone available on denial", async () => {
  const getUserMedia = vi.fn().mockRejectedValue(new Error("denied"));
  const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
  });
  try {
    render(
      <AudioMonitor
        lang="vi"
        input={{
          audio: true,
          signal: true,
          sidetone: false,
          volumes: [40, 50, 50, 50],
          routes: [true, true, true, false],
          side: 50,
          tone: 1000,
          mic: true,
        }}
      />,
    );
    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Bật micro" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/âm mẫu/),
    );
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true });
    expect(screen.getByRole("button", { name: "Bật âm thanh" })).toBeEnabled();
  } finally {
    if (original) Object.defineProperty(navigator, "mediaDevices", original);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }
});

it("records only on request, gates local replay on Enable audio and keeps the clip across Mute all", async () => {
  const stop = vi.fn();
  const start = vi.fn();
  const revoke = vi.fn();
  const create = vi.fn(() => "blob:local-only");
  const old = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi
        .fn()
        .mockResolvedValue({
          getAudioTracks: () => [],
          getTracks: () => [{ stop }],
        }),
    },
  });
  class Recorder {
    start = start;
    ondataavailable?: (e: { data: Blob }) => void;
    onstop?: () => void;
    state = "recording";
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["qa"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", Recorder);
  const node = () => ({
    connect: (target: AudioNode) => target,
    disconnect: vi.fn(),
    start: vi.fn(),
    frequency: { value: 0 },
    gain: { value: 0, setTargetAtTime: vi.fn() },
  });
  vi.stubGlobal(
    "AudioContext",
    class {
      createGain = node;
      createOscillator = node;
      createBufferSource = node;
      createMediaStreamSource = node;
      createBuffer = () => ({ getChannelData: () => new Float32Array(1) });
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn();
    },
  );
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const OriginalURL = URL;
  vi.stubGlobal(
    "URL",
    class extends OriginalURL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    },
  );
  try {
    const result = render(
      <AudioMonitor
        lang="en"
        input={{
          audio: false,
          signal: false,
          sidetone: false,
          volumes: [50],
          routes: [true],
          side: 50,
          tone: 800,
          mic: true,
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Enable mic" }));
    const record = await screen.findByRole(
      "button",
      { name: "Record locally" },
      { timeout: 500 },
    );
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(record);
    expect(start).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(create).toHaveBeenCalledOnce();
    expect(result.container.querySelector("audio")).toBeNull();
    expect(screen.getByRole("button", { name: "Discard recording" })).toBeEnabled();
    const enable = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Enable audio" }));
      const player = await screen.findByLabelText<HTMLAudioElement>("Local replay");
      expect(player).toHaveAttribute("src", "blob:local-only");
      expect(player.controls).toBe(true);
      expect(player.autoplay).toBe(false);
      return player;
    };
    const player = await enable();
    await player.play();
    fireEvent.click(screen.getByRole("button", { name: "Mute all" }));
    expect(pause).toHaveBeenCalledOnce();
    expect(result.container.querySelector("audio")).toBeNull();
    player.muted = false;
    expect(player).not.toHaveAttribute("src");
    expect(load).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(await enable()).not.toBe(player);
    expect(play).toHaveBeenCalledOnce();
    result.unmount();
    expect(stop).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:local-only");
  } finally {
    pause.mockRestore();
    load.mockRestore();
    play.mockRestore();
    vi.unstubAllGlobals();
    if (old) Object.defineProperty(navigator, "mediaDevices", old);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }
});
