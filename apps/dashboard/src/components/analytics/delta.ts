export interface StatDelta {
  value: number;
  unit: '%' | 'pp' | 'pts';
  /** `'positive'` (default): increase is good. `'negative'`: decrease is good (errors, buffering). */
  polarity?: 'positive' | 'negative';
  /** Context shown in tooltip and screen-reader label (e.g. "vs previous period"). */
  comparisonLabel?: string;
}

export type DeltaTone = 'positive' | 'negative' | 'neutral';

export interface FormattedDelta {
  text: string;
  direction: 'up' | 'down' | 'flat';
  tone: DeltaTone;
}

/** Format a period-over-period delta with locale decimal marks, sign, unit and semantic tone. */
export function formatStatDelta(
  delta: StatDelta,
  locale: string,
  units: { pp: string; pts: string },
): FormattedDelta {
  const { value, unit, polarity = 'positive' } = delta;
  const direction: 'up' | 'down' | 'flat' = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';

  let tone: DeltaTone = 'neutral';
  if (direction === 'up') tone = polarity === 'positive' ? 'positive' : 'negative';
  else if (direction === 'down') tone = polarity === 'positive' ? 'negative' : 'positive';

  const abs = Math.abs(value);
  const num = new Intl.NumberFormat(locale, {
    maximumFractionDigits: unit === 'pts' ? 0 : 1,
  }).format(abs);
  const sign = value > 0 ? '+' : value < 0 ? '\u2212' : '';
  const suffix = unit === '%' ? '%' : unit === 'pp' ? ` ${units.pp}` : ` ${units.pts}`;

  return {
    text: `${sign}${num}${suffix}`,
    direction,
    tone,
  };
}
