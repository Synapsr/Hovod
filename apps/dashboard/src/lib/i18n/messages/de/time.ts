import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'gerade eben',
  minutesAgo: {
    one: 'vor {count} Minute',
    other: 'vor {count} Minuten',
  },
  inMinutes: {
    one: 'in {count} Minute',
    other: 'in {count} Minuten',
  },
  hoursAgo: {
    one: 'vor {count} Stunde',
    other: 'vor {count} Stunden',
  },
  inHours: {
    one: 'in {count} Stunde',
    other: 'in {count} Stunden',
  },
  daysAgo: {
    one: 'vor {count} Tag',
    other: 'vor {count} Tagen',
  },
  inDays: {
    one: 'in {count} Tag',
    other: 'in {count} Tagen',
  },
  monthsAgo: {
    one: 'vor {count} Monat',
    other: 'vor {count} Monaten',
  },
  inMonths: {
    one: 'in {count} Monat',
    other: 'in {count} Monaten',
  },
  yearsAgo: {
    one: 'vor {count} Jahr',
    other: 'vor {count} Jahren',
  },
  inYears: {
    one: 'in {count} Jahr',
    other: 'in {count} Jahren',
  },
  yesterday: 'gestern',
  tomorrow: 'morgen',
};

export default time;
