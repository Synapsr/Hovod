import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'zojuist',
  minutesAgo: {
    one: '{count} minuut geleden',
    other: '{count} minuten geleden',
  },
  inMinutes: {
    one: 'over {count} minuut',
    other: 'over {count} minuten',
  },
  hoursAgo: {
    one: '{count} uur geleden',
    other: '{count} uur geleden',
  },
  inHours: {
    one: 'over {count} uur',
    other: 'over {count} uur',
  },
  daysAgo: {
    one: '{count} dag geleden',
    other: '{count} dagen geleden',
  },
  inDays: {
    one: 'over {count} dag',
    other: 'over {count} dagen',
  },
  monthsAgo: {
    one: '{count} maand geleden',
    other: '{count} maanden geleden',
  },
  inMonths: {
    one: 'over {count} maand',
    other: 'over {count} maanden',
  },
  yearsAgo: {
    one: '{count} jaar geleden',
    other: '{count} jaar geleden',
  },
  inYears: {
    one: 'over {count} jaar',
    other: 'over {count} jaar',
  },
  yesterday: 'gisteren',
  tomorrow: 'morgen',
};

export default time;
