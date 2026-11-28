import type { PlaybackRegion } from "./playbackScore";

const sampleUrls = [
  [61, new URL("./assets/harmonica/61.wav", import.meta.url).href],
  [65, new URL("./assets/harmonica/65.wav", import.meta.url).href],
  [68, new URL("./assets/harmonica/68.wav", import.meta.url).href],
  [71, new URL("./assets/harmonica/71.wav", import.meta.url).href],
  [73, new URL("./assets/harmonica/73.wav", import.meta.url).href],
  [86, new URL("./assets/harmonica/86.wav", import.meta.url).href],
  [92, new URL("./assets/harmonica/92.wav", import.meta.url).href],
] as const;

const sustainLoopStart = 0.08;

export async function loadHarmonica(context: AudioContext) {
  return Promise.all(sampleUrls.map(async ([pitch, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("无法载入口琴采样，请重试。");
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    return { pitch, buffer };
  }));
}

type SampleBank = Awaited<ReturnType<typeof loadHarmonica>>;

function soundingEvent(events: PlaybackRegion["events"], position: number) {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (events[middle].start <= position) low = middle + 1;
    else high = middle;
  }
  const event = events[low - 1];
  return event && position < event.end ? event.index : null;
}

export function playRegion(
  context: AudioContext,
  samples: SampleBank,
  region: PlaybackRegion,
  speed: number,
  looping: boolean,
  from: number,
  onNote: (index: number | null) => void,
  onEnd: () => void,
) {
  const output = context.createGain();
  output.connect(context.destination);
  const sources = new Set<AudioBufferSourceNode>();
  const startTime = context.currentTime + 0.045;
  const origin = startTime - from / speed;
  const cycleLength = region.duration / speed;
  let cycle = 0;
  let nextSound = 0;
  let timer: number | undefined;

  function position() {
    const elapsed = Math.max(from, (context.currentTime - origin) * speed);
    return looping ? elapsed % region.duration : Math.min(region.duration, elapsed);
  }

  function stop() {
    window.clearInterval(timer);
    const now = context.currentTime;
    output.gain.setTargetAtTime(0, now, 0.004);
    for (const source of sources) source.stop(now + 0.02);
    window.setTimeout(() => output.disconnect(), 35);
  }

  function playNote(pitch: number, start: number, end: number) {
    const sample = samples.reduce((nearest, current) =>
      Math.abs(pitch - current.pitch) < Math.abs(pitch - nearest.pitch) ? current : nearest);
    const source = context.createBufferSource();
    source.buffer = sample.buffer;
    source.loop = true;
    source.loopStart = sustainLoopStart;
    source.loopEnd = sample.buffer.duration;
    source.playbackRate.value = 2 ** ((pitch - sample.pitch) / 12);

    const envelope = context.createGain();
    const duration = end - start;
    const attack = start + Math.min(0.018, duration / 3);
    const releaseEnd = end - Math.min(0.016, duration / 10);
    const releaseStart = releaseEnd - Math.min(0.028, duration / 3);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.8, attack);
    envelope.gain.setValueAtTime(0.8, releaseStart);
    envelope.gain.linearRampToValueAtTime(0, releaseEnd);
    source.connect(envelope).connect(output);
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      envelope.disconnect();
    };
    source.start(start);
    source.stop(end);
  }

  function tick() {
    const now = context.currentTime;
    if (!looping && now >= origin + cycleLength) {
      stop();
      onEnd();
      return;
    }
    const currentCycle = Math.max(0, Math.floor((now - origin) / cycleLength));
    if (looping && cycle < currentCycle) {
      cycle = currentCycle;
      nextSound = 0;
    }
    while (region.sounds.length > 0 && (looping || cycle === 0)) {
      const sound = region.sounds[nextSound];
      const cycleStart = origin + cycle * cycleLength;
      const start = Math.max(startTime, now + 0.002, cycleStart + sound.start / speed);
      const end = cycleStart + sound.end / speed;
      if (start > now + 0.2) break;
      if (end > start) playNote(sound.pitch, start, end);
      nextSound += 1;
      if (nextSound === region.sounds.length) {
        nextSound = 0;
        cycle += 1;
      }
    }
    if (now >= startTime) onNote(soundingEvent(region.events, position()));
  }

  timer = window.setInterval(tick, 30);
  tick();
  return { stop, position };
}
