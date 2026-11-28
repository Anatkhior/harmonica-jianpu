import { useEffect, useMemo, useRef, useState } from "react";

import { loadHarmonica, playRegion } from "../harmonicaAudio";
import { defaultBpm, playbackRegion, playbackScore } from "../playbackScore";
import type { ConversionResponse } from "../types";

type PlayerProps = {
  result: ConversionResponse;
  onNote: (index: number | null) => void;
};

type AudioResources = {
  context: AudioContext;
  samples: ReturnType<typeof loadHarmonica> | null;
  loaded: Awaited<ReturnType<typeof loadHarmonica>> | null;
};

const speedOptions = [25, 50, 65, 75, 85, 100];

export function PracticePlayer({ result, onNote }: PlayerProps) {
  const [baseTempo, setBaseTempo] = useState(String(defaultBpm));
  const hasInitialTempo = result.tempoChanges?.some((change) => change.offsetQuarter === 0 && change.bpm > 0);
  const baseBpm = Number(baseTempo);
  const validTempo = baseBpm >= 20 && baseBpm <= 320;
  const score = useMemo(() => playbackScore(result, validTempo ? baseBpm : defaultBpm), [result, baseBpm, validTempo]);
  const [speed, setSpeed] = useState(100);
  const [looping, setLooping] = useState(false);
  const [first, setFirst] = useState(0);
  const [last, setLast] = useState(score.measures.length - 1);
  const [status, setStatus] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [error, setError] = useState("");
  const audio = useRef<AudioResources | null>(null);
  const playback = useRef<ReturnType<typeof playRegion> | null>(null);
  const resumeAt = useRef(0);
  const requestId = useRef(0);
  const region = useMemo(
    () => playbackRegion(score, looping ? first : 0, looping ? last : score.measures.length - 1),
    [score, first, last, looping],
  );

  useEffect(() => () => {
    requestId.current += 1;
    playback.current?.stop();
    playback.current = null;
    const context = audio.current?.context;
    audio.current = null;
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  }, []);

  function reset() {
    requestId.current += 1;
    playback.current?.stop();
    playback.current = null;
    resumeAt.current = 0;
    onNote(null);
    setStatus("idle");
  }

  function play(resources: AudioResources, rate: number, position: number) {
    if (!resources.loaded) return;
    playback.current = playRegion(
      resources.context, resources.loaded, region, rate / 100, looping, position, onNote, () => {
        playback.current = null;
        resumeAt.current = 0;
        onNote(null);
        setStatus("idle");
      },
    );
    setStatus("playing");
  }

  async function start() {
    const request = ++requestId.current;
    setError("");
    setStatus("loading");
    try {
      const resources = audio.current ?? { context: new AudioContext(), samples: null, loaded: null };
      audio.current = resources;
      await resources.context.resume();
      if (request !== requestId.current) return;
      resources.samples ??= loadHarmonica(resources.context).catch((cause: unknown) => {
        resources.samples = null;
        throw cause;
      });
      resources.loaded = await resources.samples;
      if (request === requestId.current) play(resources, speed, resumeAt.current);
    } catch (cause) {
      if (request !== requestId.current) return;
      setStatus("idle");
      setError(cause instanceof Error && cause.message.startsWith("无法") ? cause.message : "无法播放口琴音频，请重试。");
    }
  }

  function pause() {
    if (!playback.current) return;
    resumeAt.current = playback.current.position();
    playback.current.stop();
    playback.current = null;
    setStatus("paused");
  }

  function changeSpeed(rate: number) {
    setSpeed(rate);
    if (playback.current && audio.current) {
      const position = playback.current.position();
      playback.current.stop();
      play(audio.current, rate, position);
    }
  }

  return (
    <section className="practice-player" aria-label="半音阶口琴试听">
      <div className="practice-controls">
        <button
          className="practice-play"
          type="button"
          disabled={status === "loading" || region.duration <= 0 || (!hasInitialTempo && !validTempo)}
          onClick={status === "playing" ? pause : start}
        >
          {status === "loading" ? "载入口琴采样…" : status === "playing" ? "暂停" : status === "paused" ? "继续试听" : "口琴试听"}
        </button>
        <button type="button" disabled={status === "idle"} onClick={reset}>停止</button>
        <label>
          速度
          <select value={speed} disabled={status === "loading"} onChange={(event) => changeSpeed(Number(event.target.value))}>
            {speedOptions.map((option) => <option key={option} value={option}>{option}%</option>)}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={looping}
            onChange={(event) => { reset(); setLooping(event.target.checked); }}
          />
          小节循环
        </label>
        {!hasInitialTempo && (
          <label>
            基准速度
            <input
              type="number"
              min="20"
              max="320"
              value={baseTempo}
              disabled={status === "playing" || status === "loading"}
              onChange={(event) => { reset(); setBaseTempo(event.target.value); }}
            />
            BPM
          </label>
        )}
      </div>
      {looping && (
        <div className="practice-range">
          <label>
            起始小节
            <select value={first} onChange={(event) => {
              const index = Number(event.target.value);
              reset();
              setFirst(index);
              setLast(Math.max(index, last));
            }}>
              {score.measures.map(([number], index) => <option key={number} value={index}>{number}</option>)}
            </select>
          </label>
          <label>
            结束小节
            <select value={last} onChange={(event) => {
              const index = Number(event.target.value);
              reset();
              setLast(index);
              setFirst(Math.min(index, first));
            }}>
              {score.measures.map(([number], index) => <option key={number} value={index}>{number}</option>)}
            </select>
          </label>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
