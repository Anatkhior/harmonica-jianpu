import { useState } from "react";

import type { ConversionResponse, JianpuEvent } from "../types";
import { JianpuMeasure } from "./JianpuMeasure";
import { PracticePlayer } from "./PracticePlayer";

type ConversionResultProps = {
  result: ConversionResponse | null;
};

function groupByMeasure(events: JianpuEvent[]) {
  const grouped = new Map<number, JianpuEvent[]>();
  for (const event of events) {
    const measure = grouped.get(event.measure);
    if (measure) {
      measure.push(event);
    } else {
      grouped.set(event.measure, [event]);
    }
  }
  return Array.from(grouped.values());
}

export function ConversionResult({ result }: ConversionResultProps) {
  const [activeNote, setActiveNote] = useState<number | null>(null);
  if (!result) {
    return <div className="empty-state">上传 MusicXML 后显示转换结果</div>;
  }

  const measures = groupByMeasure(result.events);
  const playing = activeNote === null ? undefined : result.events[activeNote];

  return (
    <>
      {result.omr ? <p className="omr-notice">{result.omr.message}</p> : null}

      {result.warnings.length > 0 ? (
        <ul className="warnings">
          {result.warnings.map((warning, index) => (
            <li key={`${warning}-${index}`}>{warning}</li>
          ))}
        </ul>
      ) : null}

      {measures.length > 0 && (
        <>
          <PracticePlayer result={result} onNote={setActiveNote} />
          <div className="jianpu-heading">
            <strong>1=C</strong>
            <span>数字下的一条线表示八分音符，两条线表示十六分音符。右点是附点，横线表示延音。</span>
          </div>
          <div className="measure-list">
            {measures.map((events, index) => {
              const signature = events[0].timeSignature;
              const previousSignature = measures[index - 1]?.[0].timeSignature;
              return (
                <JianpuMeasure
                  key={events[0].measure}
                  events={events}
                  playing={playing}
                  timeSignature={signature && signature !== previousSignature ? signature : undefined}
                />
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
