/**
 * Count-dependent messages. A message whose wording depends on a number is one
 * key holding its plural forms, one per CLDR category the language uses:
 *
 *   videoCount: { one: '{count} video', other: '{count} videos' }
 *   videoCount: { one: '{count} film', few: '{count} filmy', many: '{count} filmów', other: '{count} filmu' }
 *
 * `plural()` picks the form with the locale's `Intl.PluralRules` and fills
 * `{count}`. Every browser we support ships plural rules for all 25 interface
 * languages, so no rule table is bundled. See README.md in this folder.
 */

export const PLURAL_CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;

export type PluralCategory = (typeof PLURAL_CATEGORIES)[number];

/** The forms of one count-dependent message. `other` is required: it is the fallback of every missing form. */
export interface PluralForms {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

const rules = new Map<string, Intl.PluralRules>();
const numbers = new Map<string, Intl.NumberFormat>();

function pluralRules(locale: string): Intl.PluralRules {
  let pr = rules.get(locale);
  if (!pr) {
    pr = new Intl.PluralRules(locale);
    rules.set(locale, pr);
  }
  return pr;
}

function formatNumber(locale: string, count: number): string {
  let nf = numbers.get(locale);
  if (!nf) {
    nf = new Intl.NumberFormat(locale);
    numbers.set(locale, nf);
  }
  return nf.format(count);
}

/** The CLDR category of `count` in `locale` (`one`, `few`…). */
export function pluralCategory(locale: string, count: number): PluralCategory {
  return pluralRules(locale).select(count);
}

/** Whether a message value is a set of plural forms rather than a plain string. */
export function isPluralForms(value: unknown): value is PluralForms {
  return typeof value === 'object' && value !== null && typeof (value as { other?: unknown }).other === 'string';
}

/**
 * The form `locale`'s rules pick for `count` (`other` when that form is
 * missing or empty), with `{count}` replaced by `formatted` or by the count in
 * the locale's number format. Other placeholders are left for the caller.
 */
export function plural(locale: string, count: number, forms: PluralForms, formatted?: string): string {
  const template = forms[pluralCategory(locale, count)] || forms.other;
  return template.split('{count}').join(formatted ?? formatNumber(locale, count));
}

/**
 * The categories a language needs for whole counts: those its rules give to
 * 0…`max` (the app only counts whole items), plus `other`, which every entry
 * keeps as the fallback. Polish: one, few, many, other. Run where Intl has
 * full CLDR data (Node does).
 */
export function requiredCategories(locale: string, max = 1000): PluralCategory[] {
  const pr = new Intl.PluralRules(locale);
  const found = new Set<PluralCategory>(['other']);
  for (let n = 0; n <= max; n++) found.add(pr.select(n));
  return PLURAL_CATEGORIES.filter((c) => found.has(c));
}

/**
 * What is wrong with one plural entry of `locale`: a form its language needs
 * that is missing, a category that does not exist, a value that is not text,
 * or a form without `{count}` (a sentence for exactly one item belongs in its
 * own key, not in a plural form).
 */
export function pluralFormProblems(locale: string, entry: object): string[] {
  const forms = entry as Record<string, unknown>;
  const problems: string[] = [];
  for (const [category, text] of Object.entries(forms)) {
    if (!(PLURAL_CATEGORIES as readonly string[]).includes(category)) {
      problems.push(`unknown category "${category}"`);
    } else if (typeof text !== 'string' || text.trim() === '') {
      problems.push(`"${category}" is empty`);
    } else if (!text.includes('{count}')) {
      problems.push(`"${category}" has no {count}`);
    }
  }
  const missing = requiredCategories(locale).filter((c) => forms[c] === undefined);
  if (missing.length) problems.push(`missing ${missing.join(', ')}`);
  return problems;
}
