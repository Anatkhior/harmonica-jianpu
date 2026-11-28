from dataclasses import dataclass
from pathlib import Path

from music21 import chord, converter, meter, note, stream, tempo

from app.models import MelodyEvent


@dataclass(frozen=True)
class TempoChange:
    offset_quarter: float
    bpm: float


@dataclass(frozen=True)
class ParsedScore:
    events: list[MelodyEvent]
    tempo_changes: list[TempoChange]


def parse_musicxml(path: Path) -> list[MelodyEvent]:
    return parse_musicxml_score(path).events


def parse_musicxml_score(path: Path) -> ParsedScore:
    score = converter.parse(path).flatten()
    events: list[MelodyEvent] = []

    for item in score.notesAndRests:
        measure_number = item.measureNumber or 0
        beat = float(getattr(item, "beat", 0.0) or 0.0)
        duration = float(item.duration.quarterLength)

        if isinstance(item, chord.Chord):
            raise ValueError("Only single-line melody MusicXML is supported")

        signature = item.getContextByClass(meter.TimeSignature)
        time_signature = signature.ratioString if signature is not None else None
        offset_quarter = float(item.getOffsetBySite(score))
        measure = item.getContextByClass(stream.Measure)
        measure_offset_quarter = (
            offset_quarter - float(item.getOffsetInHierarchy(measure))
            if measure is not None
            else None
        )

        if isinstance(item, note.Rest):
            events.append(
                MelodyEvent(
                    measure=measure_number,
                    beat=beat,
                    duration_quarter=duration,
                    midi_pitch=None,
                    source_name=None,
                    is_rest=True,
                    time_signature=time_signature,
                    offset_quarter=offset_quarter,
                    measure_offset_quarter=measure_offset_quarter,
                )
            )
            continue

        if isinstance(item, note.Note):
            events.append(
                MelodyEvent(
                    measure=measure_number,
                    beat=beat,
                    duration_quarter=duration,
                    midi_pitch=item.pitch.midi,
                    source_name=item.pitch.nameWithOctave,
                    is_rest=False,
                    tie_type=item.tie.type if item.tie else None,
                    time_signature=time_signature,
                    offset_quarter=offset_quarter,
                    measure_offset_quarter=measure_offset_quarter,
                )
            )

    tempo_changes: dict[float, float] = {}
    for marking in score.getElementsByClass(tempo.MetronomeMark):
        bpm = marking.getQuarterBPM()
        if bpm is not None and bpm > 0:
            tempo_changes[float(marking.getOffsetBySite(score))] = float(bpm)

    return ParsedScore(events, [TempoChange(offset, bpm) for offset, bpm in tempo_changes.items()])
