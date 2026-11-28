export type HarmonicaPosition = {
  hole: number;
  breath: "blow" | "draw";
  slide: boolean;
  label: string;
};

export type JianpuEvent = {
  measure: number;
  beat: number;
  durationQuarter: number;
  timeSignature?: string | null;
  tieType?: string | null;
  symbol: string;
  octave: number;
  isRest: boolean;
  harmonica: HarmonicaPosition | null;
};

export type OmrMetadata = {
  engine: string;
  generatedMusicXml: boolean;
  message: string;
};

export type ConversionResponse = {
  events: JianpuEvent[];
  warnings: string[];
  sourceType?: "musicxml" | "omr";
  omr?: OmrMetadata;
};
