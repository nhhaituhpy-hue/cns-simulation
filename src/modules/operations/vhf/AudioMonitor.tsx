"use client";

import { useEffect, useRef, useState } from "react";
import { mix } from "./mix";
import css from "./station.module.css";

type MonitorInput = {
  audio: boolean;
  signal: boolean;
  sidetone: boolean;
  mic: boolean;
  volumes: number[];
  routes: boolean[];
  side: number;
  tone: number;
};

function createMonitor() {
  const ctx = new AudioContext();
  function output(node: AudioNode) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    node.connect(gain).connect(ctx.destination);
    return gain;
  }
  function oscillator(hz: number) {
    const node = ctx.createOscillator();
    node.frequency.value = hz;
    const gain = output(node);
    node.start();
    return { node, gain };
  }
  const rx = oscillator(620);
  const side = oscillator(1000);
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const noise = output(source);
  source.start();
  let live: MediaStreamAudioSourceNode | undefined;
  const mic = ctx.createGain();
  mic.gain.value = 0;
  mic.connect(ctx.destination);
  const ramp = (node: GainNode, target: number) => {
    node.gain.setTargetAtTime(target, ctx.currentTime, 0.012);
  };
  return {
    update(
      gains: ReturnType<typeof mix>,
      hz: number,
      stream: MediaStream | null,
    ) {
      if (live?.mediaStream !== stream) {
        live?.disconnect();
        live = stream ? ctx.createMediaStreamSource(stream) : undefined;
        live?.connect(mic);
      }
      side.node.frequency.value = hz;
      ramp(rx.gain, gains.rx);
      ramp(noise, gains.noise);
      ramp(side.gain, live ? 0 : gains.sidetone);
      ramp(mic, live ? gains.sidetone : 0);
    },
    resume: () => ctx.resume(),
    close() {
      live?.disconnect();
      void ctx.close();
    },
  };
}

export function AudioMonitor({
  lang,
  input,
  localOnly = false,
}: {
  localOnly?: boolean;
  lang: "vi" | "en";
  input: MonitorInput;
}) {
  const t = (vi: string, en: string) => (lang === "vi" ? vi : en);
  const [enabled, setEnabled] = useState(false);
  const [master, setMaster] = useState(25);
  const [route, setRoute] = useState(0);
  const [mic, setMic] = useState<"off" | "pending" | "on" | "denied">("off");
  const [failed, setFailed] = useState(false);
  const monitor = useRef<ReturnType<typeof createMonitor> | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const recording = useRef<MediaRecorder | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [recordError, setRecordError] = useState(false);
  const timeout = useRef<number | undefined>(undefined);
  const replay = useRef<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [clip, setClip] = useState("");
  function forget() {
    if (replay.current) URL.revokeObjectURL(replay.current);
    replay.current = null;
    setClip("");
  }
  function toggleRecord() {
    if (recording.current) {
      if (recording.current.state !== "inactive") recording.current.stop();
      return;
    }
    if (!stream.current) return;
    try {
      const recorder = new MediaRecorder(stream.current);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        if (recording.current !== recorder) return;
        window.clearTimeout(timeout.current);
        recording.current = null;
        setCapturing(false);
        if (!chunks.length) {
          setRecordError(true);
          return;
        }
        forget();
        const url = URL.createObjectURL(
          new Blob(chunks, { type: recorder.mimeType }),
        );
        replay.current = url;
        setClip(url);
      };
      recorder.onerror = () => setRecordError(true);
      recorder.start();
      recording.current = recorder;
      timeout.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 30000);
      setRecordError(false);
      setCapturing(true);
    } catch {
      setRecordError(true);
    }
  }
  const { rx, noise, sidetone } = mix({
    ...input,
    level: input.volumes[route],
    connected: input.routes[route],
    master: enabled ? master : 0,
  });
  useEffect(
    () => () => {
      generation.current++;
      window.clearTimeout(timeout.current);
      const recorder = recording.current;
      recording.current = null;
      if (recorder?.state === "recording") recorder.stop();
      if (replay.current) URL.revokeObjectURL(replay.current);
      stream.current?.getTracks().forEach((track) => track.stop());
      monitor.current?.close();
      monitor.current = null;
    },
    [],
  );
  useEffect(() => {
    monitor.current?.update(
      { rx, noise, sidetone },
      input.tone,
      mic === "on" && input.mic ? stream.current : null,
    );
  }, [rx, noise, sidetone, input.tone, input.mic, mic, enabled]);
  function stopMic() {
    generation.current++;
    if (recording.current?.state === "recording") recording.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setMic("off");
  }
  async function toggleMic() {
    if (mic === "on" || mic === "pending") return stopMic();
    const id = ++generation.current;
    setMic("pending");
    try {
      const next = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation.current !== id) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      next.getAudioTracks().forEach((track) =>
        track.addEventListener(
          "ended",
          () => {
            if (generation.current === id) stopMic();
          },
          { once: true },
        ),
      );
      setMic("on");
    } catch {
      if (generation.current === id) setMic("denied");
    }
  }
  async function toggleSound() {
    if (enabled) {
      // Pause alone lets native controls restart a still-loaded clip.
      const audio = player.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      setEnabled(false);
      stopMic();
      return;
    }
    try {
      const audio = (monitor.current ??= createMonitor());
      await audio.resume();
      if (audio === monitor.current) {
        setEnabled(true);
        setFailed(false);
      }
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className={css.listen}>
      <button type="button" aria-pressed={enabled} onClick={toggleSound}>
        {enabled
          ? t("Tắt âm thanh", "Mute all")
          : t("Bật âm thanh", "Enable audio")}
      </button>
      {!localOnly && (
        <>
          <select
            aria-label={t("Nghe qua", "Listen via")}
            value={route}
            onChange={(e) => setRoute(Number(e.target.value))}
          >
            {[
              t("Loa", "Speaker"),
              t("Tai nghe", "Headset"),
              "Line",
              "VoIP",
            ].map((label, i) => (
              <option key={i} value={i}>
                {label}
                {!input.routes[i] ? " ×" : ""}
              </option>
            ))}
          </select>
          <label>
            {t("Âm lượng", "Volume")}{" "}
            <input
              type="range"
              min={0}
              max={100}
              value={master}
              onChange={(e) => setMaster(Number(e.target.value))}
            />{" "}
            {master}%
          </label>
          <button type="button" aria-pressed={mic === "on"} onClick={toggleMic}>
            {mic === "pending"
              ? t("Hủy", "Cancel")
              : mic === "on"
                ? t("Tắt micro", "Stop mic")
                : t("Bật micro", "Enable mic")}
          </button>
          {mic === "on" && typeof MediaRecorder !== "undefined" && (
            <button
              type="button"
              aria-pressed={capturing}
              onClick={toggleRecord}
              title={t(
                "Tối đa 30 giây, chỉ tại máy",
                "Local only, up to 30 seconds",
              )}
            >
              {capturing
                ? t("Dừng ghi", "Stop recording")
                : t("Ghi tại máy", "Record locally")}
            </button>
          )}
          {recordError && (
            <span role="alert">
              {t("Không ghi được micro.", "Recording unavailable.")}
            </span>
          )}
          {clip && (
            <>
              {enabled ? (
                <audio
                  ref={player}
                  style={{ maxWidth: "100%" }}
                  controls
                  controlsList="nodownload"
                  aria-label={t("Nghe lại tại máy", "Local replay")}
                  src={clip}
                />
              ) : (
                <span>
                  {t("Bật âm thanh để nghe lại.", "Enable audio to replay.")}
                </span>
              )}
              <button type="button" onClick={forget}>
                {t("Bỏ bản ghi", "Discard recording")}
              </button>
            </>
          )}
        </>
      )}
      <span role="status">
        {failed
          ? t("Không mở được âm thanh.", "Audio unavailable.")
          : mic === "denied"
            ? t(
                "Không có micro, dùng âm mẫu.",
                "Microphone unavailable; test tone selected.",
              )
            : mic === "on"
              ? t(
                  capturing
                    ? "Đang ghi tại máy · Tối đa 30 giây"
                    : "Micro đang bật · Không tải âm thanh lên máy chủ.",
                  capturing
                    ? "Recording locally · 30 s limit"
                    : "Mic active · No audio uploaded.",
                )
              : t(
                  "Giảm âm lượng trước khi nghe.",
                  "Lower volume before listening.",
                )}
      </span>
    </div>
  );
}
