import type { ConversionResponse, JianpuEvent } from "./types";

const pitchClasses = ["1", "#1", "2", "#2", "3", "4", "#4", "5", "#5", "6", "#6", "7"];
export const defaultBpm = 100;
const tolerance = 1e-6;

type TimedEvent = { index: number; start: number; end: number };
export type Sound = { pitch: number; start: number; end: number };
export type PlaybackRegion = { events: TimedEvent[]; sounds: Sound[]; duration: number };

function pitchOf(event: JianpuEvent) {
  if (event.isRest || !event.harmonica) return null;
  const pitchClass = pitchClasses.indexOf(event.symbol);
  return event.midiPitch ?? (pitchClass < 0 ? null : 60 + 12 * event.octave + pitchClass);
}

export function playbackScore(result: ConversionResponse, baseBpm = defaultBpm) {
  const tempos = [{ offsetQuarter: 0, bpm: baseBpm, seconds: 0 }];
  const changes = [...(result.tempoChanges ?? [])].sort((a, b) => a.offsetQuarter - b.offsetQuarter);
  for (const change of changes) {
    if (change.bpm <= 0 || !Number.isFinite(change.bpm) || change.offsetQuarter < 0) continue;
    const previous = tempos[tempos.length - 1];
    const seconds = previous.seconds + (change.offsetQuarter - previous.offsetQuarter) * 60 / previous.bpm;
    tempos.push({ ...change, seconds });
  }

  function time(quarter: number) {
    let index = tempos.length - 1;
    while (index > 0 && tempos[index].offsetQuarter > quarter) index -= 1;
    const tempo = tempos[index];
    return tempo.seconds + (quarter - tempo.offsetQuarter) * 60 / tempo.bpm;
  }

  const events: TimedEvent[] = [];
  const sounds: Sound[] = [];
  const measures = new Map<number, number>();
  let endQuarter = 0;
  let previousTie: string | null | undefined;
  result.events.forEach((event, index) => {
    const onset = event.offsetQuarter ?? endQuarter;
    const end = onset + Math.max(0, event.durationQuarter);
    endQuarter = Math.max(endQuarter, end);
    if (!measures.has(event.measure)) measures.set(event.measure, time(event.measureOffsetQuarter ?? onset));
    if (end <= onset) return;
    const timed = { index, start: time(onset), end: time(end) };
    events.push(timed);
    const pitch = pitchOf(event);
    const previous = sounds[sounds.length - 1];
    if (pitch !== null) {
      const continues = (event.tieType === "stop" || event.tieType === "continue")
        && (previousTie === "start" || previousTie === "continue")
        && previous?.pitch === pitch && Math.abs(previous.end - timed.start) < tolerance;
      if (continues) {
        previous.end = timed.end;
      } else {
        sounds.push({ pitch, start: timed.start, end: timed.end });
      }
    }
    previousTie = event.tieType;
  });

  return { events, sounds, measures: [...measures], duration: time(endQuarter) };
}

export function playbackRegion(score: ReturnType<typeof playbackScore>, first: number, last: number): PlaybackRegion {
  const start = score.measures[first]?.[1] ?? 0;
  const end = score.measures[last + 1]?.[1] ?? score.duration;
  const clip = <T extends { start: number; end: number }>(items: T[]) =>
    items.filter((item) => item.end > start && item.start < end).map((item) => ({
      ...item,
      start: Math.max(item.start, start) - start,
      end: Math.min(item.end, end) - start,
    }));
  return { events: clip(score.events), sounds: clip(score.sounds), duration: end - start };
}
