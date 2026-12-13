import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'lige nu',
  minutesAgo: {
    one: 'for {count} minut siden',
    other: 'for {count} minutter siden',
  },
  inMinutes: {
    one: 'om {count} minut',
    other: 'om {count} minutter',
  },
  hoursAgo: {
    one: 'for {count} time siden',
    other: 'for {count} timer siden',
  },
  inHours: {
    one: 'om {count} time',
    other: 'om {count} timer',
  },
  daysAgo: {
    one: 'for {count} dag siden',
    other: 'for {count} dage siden',
  },
  inDays: {
    one: 'om {count} dag',
    other: 'om {count} dage',
  },
  monthsAgo: {
    one: 'for {count} måned siden',
    other: 'for {count} måneder siden',
  },
  inMonths: {
    one: 'om {count} måned',
    other: 'om {count} måneder',
  },
  yearsAgo: {
    one: 'for {count} år siden',
    other: 'for {count} år siden',
  },
  inYears: {
    one: 'om {count} år',
    other: 'om {count} år',
  },
  yesterday: 'i går',
  tomorrow: 'i morgen',
};

export default time;
