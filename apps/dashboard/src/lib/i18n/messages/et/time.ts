import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'just nüüd',
  minutesAgo: {
    one: '{count} minuti eest',
    other: '{count} minuti eest',
  },
  inMinutes: {
    one: '{count} minuti pärast',
    other: '{count} minuti pärast',
  },
  hoursAgo: {
    one: '{count} tunni eest',
    other: '{count} tunni eest',
  },
  inHours: {
    one: '{count} tunni pärast',
    other: '{count} tunni pärast',
  },
  daysAgo: {
    one: '{count} päeva eest',
    other: '{count} päeva eest',
  },
  inDays: {
    one: '{count} päeva pärast',
    other: '{count} päeva pärast',
  },
  monthsAgo: {
    one: '{count} kuu eest',
    other: '{count} kuu eest',
  },
  inMonths: {
    one: '{count} kuu pärast',
    other: '{count} kuu pärast',
  },
  yearsAgo: {
    one: '{count} aasta eest',
    other: '{count} aasta eest',
  },
  inYears: {
    one: '{count} aasta pärast',
    other: '{count} aasta pärast',
  },
  yesterday: 'eile',
  tomorrow: 'homme',
};

export default time;
