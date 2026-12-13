/**
 * Picks the singular or plural message for a count with the locale's own rules
 * (French uses the singular for 0 and 1, English only for 1), then fills
 * `{count}` with the locale's number formatting.
 */
const rules = new Map<string, Intl.PluralRules>();

export function plural(locale: string, count: number, forms: { one: string; other: string }, formatted?: string): string {
  let pr = rules.get(locale);
  if (!pr) {
    pr = new Intl.PluralRules(locale);
    rules.set(locale, pr);
  }
  const message = pr.select(count) === 'one' ? forms.one : forms.other;
  return message.replace('{count}', formatted ?? new Intl.NumberFormat(locale).format(count));
}
