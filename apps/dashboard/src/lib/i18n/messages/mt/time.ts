import type { Messages } from '../../types.js';

/**
 * Relative times in Maltese. Chromium has no relative-time data for Maltese, so
 * "5 minutes ago" is built from these messages there (Firefox words it
 * itself). Until they are translated, Chromium shows the English ones.
 * Keys: minutesAgo, inMinutes, hoursAgo, inHours, daysAgo, inDays,
 * monthsAgo, inMonths, yearsAgo, inYears (plural forms: one, two, few, many, other),
 * yesterday, tomorrow, justNow. See README.md in lib/i18n.
 */
const time: Messages<'time'> = {};

export default time;
