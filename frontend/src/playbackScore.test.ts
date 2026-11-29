import { expect, test } from "vitest";

import { playbackRegion, playbackScore } from "./playbackScore";
import type { JianpuEvent } from "./types";

test("uses absolute offsets, tempo changes, and ties when cutting a loop", () => {
  const note: JianpuEvent = {
    measure: 1, beat: 1, durationQuarter: 1, symbol: "1", octave: 0,
    isRest: false, harmonica: { hole: 1, breath: "blow", slide: false, label: "1吹" },
  };
  const score = playbackScore({
    warnings: [],
    tempoChanges: [{ offsetQuarter: 0, bpm: 120 }, { offsetQuarter: 3, bpm: 60 }],
    events: [
      { ...note, offsetQuarter: 1, measureOffsetQuarter: 0, tieType: "start" },
      { ...note, offsetQuarter: 2, measureOffsetQuarter: 2, measure: 2, tieType: "stop", durationQuarter: 2 },
      { ...note, offsetQuarter: 4, measureOffsetQuarter: 4, measure: 3, midiPitch: 61 },
    ],
  });

  expect(score.sounds).toEqual([
    { pitch: 60, start: 0.5, end: 2.5 },
    { pitch: 61, start: 2.5, end: 3.5 },
  ]);
  expect(playbackRegion(score, 1, 1)).toEqual({
    duration: 1.5,
    events: [{ index: 1, start: 0, end: 1.5 }],
    sounds: [{ pitch: 60, start: 0, end: 1.5 }],
  });
});

test("plays older conversion data in order with silent rests and out-of-range notes", () => {
  const note: JianpuEvent = {
    measure: 1, beat: 1, durationQuarter: 1, symbol: "3", octave: 1,
    isRest: false, harmonica: { hole: 6, breath: "blow", slide: false, label: "6吹" },
  };
  const score = playbackScore({
    warnings: [],
    events: [
      note,
      { ...note, beat: 2, isRest: true, harmonica: null },
      { ...note, beat: 3, harmonica: null, octave: -1 },
      { ...note, beat: 4 },
    ],
  });
  expect(score.sounds).toEqual([
    { pitch: 76, start: 0, end: 0.6 },
    { pitch: 76, start: 1.8, end: 2.4 },
  ]);
});
