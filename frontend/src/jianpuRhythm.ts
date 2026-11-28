const DURATION_TOLERANCE = 1e-9;

export function quarterLengthText(duration: number) {
  for (let denominator = 1; denominator <= 64; denominator += 1) {
    const numerator = Math.round(duration * denominator);
    if (Math.abs(duration - numerator / denominator) < DURATION_TOLERANCE) {
      return denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
    }
  }
  return String(duration);
}

export function jianpuRhythm(duration: number) {
  if (Number.isInteger(duration) && duration >= 1 && duration <= 8) {
    return { underlines: 0, dots: 0, extensions: duration - 1 };
  }

  for (let underlines = 0; underlines <= 8; underlines += 1) {
    const base = 2 ** -underlines;
    for (let dots = 0; dots <= 4; dots += 1) {
      const dotted = base * (2 - 2 ** -dots);
      if (Math.abs(duration - dotted) < DURATION_TOLERANCE) {
        return { underlines, dots, extensions: 0 };
      }
    }
  }

  const annotation = duration === 0 ? "装饰音" : `${quarterLengthText(duration)} ♩`;
  return { underlines: 0, dots: 0, extensions: 0, annotation };
}
