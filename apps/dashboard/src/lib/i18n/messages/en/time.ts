export default {
  justNow: 'just now',
  /*
   * Relative times ("5 minutes ago", "in 3 days"), used only where the browser
   * has no relative-time data for the language (Chromium: Irish, Maltese);
   * elsewhere Intl.RelativeTimeFormat words them.
   */
  minutesAgo: {
    one: '{count} minute ago',
    other: '{count} minutes ago',
  },
  inMinutes: {
    one: 'in {count} minute',
    other: 'in {count} minutes',
  },
  hoursAgo: {
    one: '{count} hour ago',
    other: '{count} hours ago',
  },
  inHours: {
    one: 'in {count} hour',
    other: 'in {count} hours',
  },
  daysAgo: {
    one: '{count} day ago',
    other: '{count} days ago',
  },
  inDays: {
    one: 'in {count} day',
    other: 'in {count} days',
  },
  monthsAgo: {
    one: '{count} month ago',
    other: '{count} months ago',
  },
  inMonths: {
    one: 'in {count} month',
    other: 'in {count} months',
  },
  yearsAgo: {
    one: '{count} year ago',
    other: '{count} years ago',
  },
  inYears: {
    one: 'in {count} year',
    other: 'in {count} years',
  },
  yesterday: 'yesterday',
  tomorrow: 'tomorrow',
};
