import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'току-що',
  minutesAgo: {
    one: 'преди {count} минута',
    other: 'преди {count} минути',
  },
  inMinutes: {
    one: 'след {count} минута',
    other: 'след {count} минути',
  },
  hoursAgo: {
    one: 'преди {count} час',
    other: 'преди {count} часа',
  },
  inHours: {
    one: 'след {count} час',
    other: 'след {count} часа',
  },
  daysAgo: {
    one: 'преди {count} ден',
    other: 'преди {count} дни',
  },
  inDays: {
    one: 'след {count} ден',
    other: 'след {count} дни',
  },
  monthsAgo: {
    one: 'преди {count} месец',
    other: 'преди {count} месеца',
  },
  inMonths: {
    one: 'след {count} месец',
    other: 'след {count} месеца',
  },
  yearsAgo: {
    one: 'преди {count} година',
    other: 'преди {count} години',
  },
  inYears: {
    one: 'след {count} година',
    other: 'след {count} години',
  },
  yesterday: 'вчера',
  tomorrow: 'утре',
};

export default time;
