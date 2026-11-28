import type { CSSProperties } from "react";

import { jianpuRhythm, quarterLengthText } from "../jianpuRhythm";
import type { JianpuEvent } from "../types";

type MeasureProps = {
  events: JianpuEvent[];
  playing?: JianpuEvent;
  timeSignature?: string;
};

type NotatedEvent = {
  event: JianpuEvent;
  rhythm: ReturnType<typeof jianpuRhythm>;
};

function groupByBeat(notes: NotatedEvent[]) {
  const beats: NotatedEvent[][] = [];
  let previousBeat: number | undefined;
  for (const note of notes) {
    const beat = Math.floor(note.event.beat + 1e-9);
    if (beat !== previousBeat) {
      beats.push([]);
      previousBeat = beat;
    }
    beats[beats.length - 1].push(note);
  }
  return beats;
}

function octaveDots(octave: number) {
  return Array.from({ length: Math.abs(octave) }, (_, index) => <i key={index} />);
}

function isBeamed(note: NotatedEvent | undefined, line: number) {
  return note !== undefined && !note.event.isRest && note.rhythm.underlines > line;
}

function JianpuNote({
  note,
  previous,
  next,
  playing,
}: {
  note: NotatedEvent;
  previous?: NotatedEvent;
  next?: NotatedEvent;
  playing: boolean;
}) {
  const { event, rhythm } = note;
  const tiedFromPrevious = event.tieType === "stop" || event.tieType === "continue";
  const tiedToNext = event.tieType === "start" || event.tieType === "continue";
  const pitch = event.isRest ? "休止符" : event.symbol;
  const octave = event.octave ? `，${event.octave > 0 ? "高" : "低"}${Math.abs(event.octave)}个八度` : "";
  const continuation = tiedFromPrevious ? "，延续前音" : "";
  const duration = quarterLengthText(event.durationQuarter);

  return (
    <span className="note-cell" aria-current={playing ? "true" : undefined}>
      <span className="jianpu-note">
        <span
          className="jianpu-notation"
          role="img"
          aria-label={`${pitch}${octave}，时值为 ${duration} 个四分音符${continuation}`}
        >
          {tiedFromPrevious && <span className="jianpu-tie jianpu-tie-in" />}
          {tiedToNext && <span className="jianpu-tie jianpu-tie-out" />}
          <span className="jianpu-octave jianpu-octave-high">
            {event.octave > 0 && octaveDots(event.octave)}
          </span>
          <span className="jianpu-symbol">
            <span className="jianpu-digit">
              {event.symbol.startsWith("#") && <span className="jianpu-accidental">♯</span>}
              {event.symbol.replace(/^#/, "")}
              {rhythm.dots > 0 && <span className="jianpu-augmentation">{"·".repeat(rhythm.dots)}</span>}
            </span>
          </span>
          <span className="jianpu-underlines">
            {Array.from({ length: rhythm.underlines }, (_, line) => {
              const joinLeft = !event.isRest && isBeamed(previous, line);
              const joinRight = !event.isRest && isBeamed(next, line);
              return (
                <i
                  key={line}
                  className="jianpu-underline"
                  style={{ marginLeft: joinLeft ? 0 : "25%", marginRight: joinRight ? 0 : "25%" }}
                />
              );
            })}
          </span>
          <span className="jianpu-octave jianpu-octave-low">
            {event.octave < 0 && octaveDots(event.octave)}
          </span>
        </span>
        {rhythm.annotation && <span className="jianpu-duration">{rhythm.annotation}</span>}
        <span className="harmonica-label">{event.harmonica?.label ?? (event.isRest ? "" : "—")}</span>
      </span>
      {Array.from({ length: rhythm.extensions }, (_, index) => (
        <span className="jianpu-extension" key={index} aria-hidden="true">
          {event.isRest ? "0" : "–"}
        </span>
      ))}
    </span>
  );
}

export function JianpuMeasure({ events, playing, timeSignature }: MeasureProps) {
  const notes = events.map((event) => ({ event, rhythm: jianpuRhythm(event.durationQuarter) }));
  const beats = groupByBeat(notes);
  const layout = {
    "--octave-high": Math.max(0, ...events.map((event) => event.octave)),
    "--octave-low": Math.max(0, ...events.map((event) => -event.octave)),
    "--rhythm-lines": Math.max(...notes.map((note) => note.rhythm.underlines)),
    "--tie-space": events.some((event) => event.tieType) ? 1 : 0,
  } as CSSProperties;

  return (
    <div className="measure" style={layout}>
      <span className="measure-number">
        第 {events[0].measure} 小节
        {timeSignature && <span className="measure-meter">{timeSignature}</span>}
      </span>
      <div className="measure-notes">
        {beats.map((beat, index) => (
          <span className="jianpu-beat" key={index}>
            {beat.map((note, noteIndex) => (
              <JianpuNote
                key={noteIndex}
                note={note}
                previous={beat[noteIndex - 1]}
                next={beat[noteIndex + 1]}
                playing={note.event === playing}
              />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
