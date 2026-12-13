# Interface translations

The dashboard, the sign-in pages and the public watch and embed pages speak 25
languages. Each language has one folder in `messages/<locale>/`, with one module
per namespace (`library.ts`, `members.ts`…) listed in its `index.ts`.

- **English is the source of truth.** `messages/en/<namespace>.ts` defines every
  key and types every other locale. Add a new key there first.
- **A locale is any subset of the English keys, and no others.** A key a locale
  does not translate (or leaves empty) is shown in English.
- French, German and Spanish are complete and must stay so; the other locales
  are filled in by translation pull requests.
- Placeholders such as `{name}` or `{date}` are kept as they are, in any order
  the sentence needs.

## Messages that depend on a number

A message whose wording changes with a number is **one key holding its plural
forms**, one per [CLDR plural category](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html)
the language uses: `zero`, `one`, `two`, `few`, `many` and `other`.

English and French need `one` and `other`:

```ts
// messages/en/library.ts
results: {
  one: '{count} video found',
  other: '{count} videos found',
},
```

Polish needs `one`, `few` and `many` for whole numbers. `other` is always
required: it is the fallback of every form, and in Polish it is the form for
fractions.

```ts
// messages/pl/library.ts
results: {
  one: 'Znaleziono {count} film',     // 1
  few: 'Znaleziono {count} filmy',    // 2–4, 22–24, 32–34…
  many: 'Znaleziono {count} filmów',  // 0, 5–21, 25–31…
  other: 'Znaleziono {count} filmu',  // 1,5 (fractions)
},
```

The app picks the form with the browser's `Intl.PluralRules` for the language
and replaces `{count}` with the number in the language's format (`1 200`,
`1.200`…). A missing form falls back to `other`.

Rules:

- **Every form contains `{count}`.** `{count}` is always the number that picks
  the form. A message can hold other placeholders too (`{used} of {count} seats
  used`: the form follows the plan's limit, `{count}`).
- **Write the forms your language needs, no more.** The report below lists them
  for each language, and fails when one is missing. An unknown category (`fewer`,
  `plural`) is a type error.
- **A sentence for exactly one item that does not show the number is not a
  plural form.** "This line was also changed elsewhere" is its own key
  (`videoDetail.transcriptConflictOne`), shown only when the count is 1; the
  plural key (`videoDetail.transcriptConflict`) covers every other count, with
  `{count}` in each form. Putting such a sentence in `one` would be wrong
  wherever `one` covers other numbers: in Lithuanian it also covers 21, 31…, in
  French 0.

In code, use `fmt.plural(count, t.library.results)` from `useT()` (or `plural()`
from `plural.ts` outside React). Never pick a plural form yourself
(`count === 1 ? one : other`): `count === 1` only chooses an exact-one
sentence like the one above.

A key a language does not translate yet is shown in English, and its English
forms are picked with English rules ("21 videos found" in Lithuanian, "0
videos" in French), with the number still in the language's format.

## Relative times

"5 minutes ago" and "in 3 days" come from the browser's `Intl.RelativeTimeFormat`.
Chromium has no such data for Irish and Maltese; there, the app builds them from
the `time` messages (`minutesAgo`, `inMinutes`, … `inYears`, `yesterday`,
`tomorrow`) with the same units and thresholds. They are plural forms like any
other.

- `time.justNow` is needed in every language.
- The other twelve `time` keys are needed only in the languages listed in
  `RELATIVE_TIME_LOCALES` (`loader.ts`): Irish and Maltese
  (`messages/ga/time.ts`, `messages/mt/time.ts`), and English, French, German
  and Spanish, kept complete as references. Elsewhere the browser words
  relative times itself and the report does not count them as missing; a
  language may still add them, and they are checked like any plural entry.

Built from the messages, relative times are simpler than the browser's:

- **No calendar words for two days.** Only "yesterday" and "tomorrow" replace a
  number. Where the browser would say "the day before yesterday" or "the day
  after tomorrow" (Irish "arú inné", "arú amárach"; French "avant-hier",
  "après-demain"), the messages say "2 days ago" or "in 2 days".
- **Long style only.** Places that ask the browser for the short style
  ("3 min. ago") get the long wording of the messages.

## Checking a translation

```bash
npm run i18n:report -w @hovod/dashboard          # coverage, plural forms per language, plural errors
npm run i18n:report -w @hovod/dashboard -- pl    # every missing or unchanged key for Polish
```

The report counts a plural entry as one key, and measures each language
against the keys it needs (the relative-time keys only where listed above). It
exits with an error when a plural entry lacks a form its language needs, uses
an unknown category, has a form without `{count}`, or is a plain text where
English has plural forms (or the reverse); when a language has a key English
does not (a renamed or removed key, the "unknown" column); and when a
`messages/<locale>/index.ts` exists but does not load. The forms a language
needs are those `Intl.PluralRules` gives to the whole numbers 0 to 1000, plus
`other`, from the CLDR data of the Node.js running the report (Node 24: CLDR
48).
