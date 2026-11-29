import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import type { JianpuEvent } from "../types";
import { ConversionResult } from "./ConversionResult";

afterEach(() => {
  vi.restoreAllMocks();
});

test("renders duplicate warning text without duplicate key warnings", () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

  render(<ConversionResult result={{ events: [], warnings: ["同一个提示", "同一个提示"] }} />);

  expect(consoleError).not.toHaveBeenCalled();
});

test("renders OMR review notice from conversion metadata", () => {
  render(
    <ConversionResult
      result={{
        events: [],
        warnings: [],
        sourceType: "omr",
        omr: {
          engine: "audiveris",
          generatedMusicXml: true,
          message: "OMR 识别完成，请人工核对结果。",
        },
      }}
    />,
  );

  expect(screen.getByText("OMR 识别完成，请人工核对结果。")).toBeTruthy();
});

test("renders each rhythmic mark at its note and joins short notes within the same beat", () => {
  const note: JianpuEvent = {
    measure: 1,
    beat: 1,
    durationQuarter: 1,
    symbol: "7",
    octave: 0,
    isRest: false,
    harmonica: { hole: 4, breath: "draw", slide: false, label: "4吸" },
    timeSignature: "4/4",
  };
  const { container } = render(
    <ConversionResult
      result={{
        warnings: [],
        events: [
          note,
          { ...note, beat: 2, durationQuarter: 0.5 },
          { ...note, beat: 2.5, durationQuarter: 0.25, octave: 1 },
          { ...note, beat: 2.75, durationQuarter: 0.25 },
          { ...note, beat: 3, durationQuarter: 1.5 },
          { ...note, beat: 4.5, durationQuarter: 0.5, symbol: "0", isRest: true, harmonica: null },
          { ...note, measure: 2, durationQuarter: 4 },
        ],
      }}
    />,
  );

  const notes = container.querySelectorAll(".note-cell");
  expect(Array.from(notes, (element) => element.querySelectorAll(".jianpu-underline").length)).toEqual([
    0, 1, 2, 2, 0, 1, 0,
  ]);
  expect(notes[1].querySelector<HTMLElement>(".jianpu-underline")?.style.marginRight).toBe("0px");
  expect(notes[3].querySelector<HTMLElement>(".jianpu-underline")?.style.marginRight).toBe("25%");
  expect(notes[2].querySelectorAll(".jianpu-octave-high i")).toHaveLength(1);
  expect(notes[4].querySelector(".jianpu-augmentation")?.textContent).toBe("·");
  expect(notes[6].querySelectorAll(".jianpu-extension")).toHaveLength(3);
  expect(screen.getAllByText("4吸")).toHaveLength(6);
  expect(screen.getByText("4/4")).toBeTruthy();
});

test("shows tie continuation, rests and fractional durations without treating them as new quarter notes", () => {
  const note: JianpuEvent = {
    measure: 1, beat: 1, durationQuarter: 2, symbol: "2", octave: -1, isRest: false, harmonica: null,
  };
  const { container } = render(
    <ConversionResult
      result={{
        warnings: [],
        events: [
          { ...note, tieType: "start" },
          { ...note, measure: 2, tieType: "stop", durationQuarter: 1 / 3 },
          { ...note, measure: 2, beat: 2, isRest: true, symbol: "0", octave: 0 },
        ],
      }}
    />,
  );

  const notes = container.querySelectorAll(".note-cell");
  expect(notes[0].querySelector(".jianpu-tie-out")).toBeTruthy();
  expect(notes[1].querySelector(".jianpu-tie-in")).toBeTruthy();
  expect(notes[1].querySelector(".jianpu-octave-low i")).toBeTruthy();
  expect(screen.getByRole("img", { name: /1\/3 个四分音符，延续前音/ })).toBeTruthy();
  expect(notes[2].querySelector(".jianpu-extension")?.textContent).toBe("0");
});
