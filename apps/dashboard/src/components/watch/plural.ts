import { fill } from './player-strings.js';

const rules = new Map<string, Intl.PluralRules>();

/**
 * Picks `<key>_one` or `<key>_other` for `count` with the locale's plural rules
 * (French uses the singular for 0 and 1) and fills `{count}` with the locale's
 * number format, plus any other placeholder given.
 */
export function plural(
  messages: Record<string, string>,
  key: string,
  count: number,
  locale: string,
  values: Record<string, string | number> = {},
): string {
  let pr = rules.get(locale);
  if (!pr) {
    pr = new Intl.PluralRules(locale);
    rules.set(locale, pr);
  }
  const form = pr.select(count) === 'one' ? 'one' : 'other';
  const template = messages[`${key}_${form}`] ?? messages[`${key}_other`] ?? '';
  return fill(template, { ...values, count: new Intl.NumberFormat(locale).format(count) });
}
