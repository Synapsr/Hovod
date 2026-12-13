import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'μόλις τώρα',
  minutesAgo: {
    one: 'πριν από {count} λεπτό',
    other: 'πριν από {count} λεπτά',
  },
  inMinutes: {
    one: 'σε {count} λεπτό',
    other: 'σε {count} λεπτά',
  },
  hoursAgo: {
    one: 'πριν από {count} ώρα',
    other: 'πριν από {count} ώρες',
  },
  inHours: {
    one: 'σε {count} ώρα',
    other: 'σε {count} ώρες',
  },
  daysAgo: {
    one: 'πριν από {count} ημέρα',
    other: 'πριν από {count} ημέρες',
  },
  inDays: {
    one: 'σε {count} ημέρα',
    other: 'σε {count} ημέρες',
  },
  monthsAgo: {
    one: 'πριν από {count} μήνα',
    other: 'πριν από {count} μήνες',
  },
  inMonths: {
    one: 'σε {count} μήνα',
    other: 'σε {count} μήνες',
  },
  yearsAgo: {
    one: 'πριν από {count} έτος',
    other: 'πριν από {count} έτη',
  },
  inYears: {
    one: 'σε {count} έτος',
    other: 'σε {count} έτη',
  },
  yesterday: 'χθες',
  tomorrow: 'αύριο',
};

export default time;
