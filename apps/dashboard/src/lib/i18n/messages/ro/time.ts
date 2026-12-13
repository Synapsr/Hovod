import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'chiar acum',
  minutesAgo: {
    one: 'acum {count} minut',
    few: 'acum {count} minute',
    other: 'acum {count} de minute',
  },
  inMinutes: {
    one: 'peste {count} minut',
    few: 'peste {count} minute',
    other: 'peste {count} de minute',
  },
  hoursAgo: {
    one: 'acum {count} oră',
    few: 'acum {count} ore',
    other: 'acum {count} de ore',
  },
  inHours: {
    one: 'peste {count} oră',
    few: 'peste {count} ore',
    other: 'peste {count} de ore',
  },
  daysAgo: {
    one: 'acum {count} zi',
    few: 'acum {count} zile',
    other: 'acum {count} de zile',
  },
  inDays: {
    one: 'peste {count} zi',
    few: 'peste {count} zile',
    other: 'peste {count} de zile',
  },
  monthsAgo: {
    one: 'acum {count} lună',
    few: 'acum {count} luni',
    other: 'acum {count} de luni',
  },
  inMonths: {
    one: 'peste {count} lună',
    few: 'peste {count} luni',
    other: 'peste {count} de luni',
  },
  yearsAgo: {
    one: 'acum {count} an',
    few: 'acum {count} ani',
    other: 'acum {count} de ani',
  },
  inYears: {
    one: 'peste {count} an',
    few: 'peste {count} ani',
    other: 'peste {count} de ani',
  },
  yesterday: 'ieri',
  tomorrow: 'mâine',
};

export default time;
