import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'przed chwilą',
  minutesAgo: {
    one: '{count} minutę temu',
    few: '{count} minuty temu',
    many: '{count} minut temu',
    other: '{count} minuty temu',
  },
  inMinutes: {
    one: 'za {count} minutę',
    few: 'za {count} minuty',
    many: 'za {count} minut',
    other: 'za {count} minuty',
  },
  hoursAgo: {
    one: '{count} godzinę temu',
    few: '{count} godziny temu',
    many: '{count} godzin temu',
    other: '{count} godziny temu',
  },
  inHours: {
    one: 'za {count} godzinę',
    few: 'za {count} godziny',
    many: 'za {count} godzin',
    other: 'za {count} godziny',
  },
  daysAgo: {
    one: '{count} dzień temu',
    few: '{count} dni temu',
    many: '{count} dni temu',
    other: '{count} dnia temu',
  },
  inDays: {
    one: 'za {count} dzień',
    few: 'za {count} dni',
    many: 'za {count} dni',
    other: 'za {count} dnia',
  },
  monthsAgo: {
    one: '{count} miesiąc temu',
    few: '{count} miesiące temu',
    many: '{count} miesięcy temu',
    other: '{count} miesiąca temu',
  },
  inMonths: {
    one: 'za {count} miesiąc',
    few: 'za {count} miesiące',
    many: 'za {count} miesięcy',
    other: 'za {count} miesiąca',
  },
  yearsAgo: {
    one: '{count} rok temu',
    few: '{count} lata temu',
    many: '{count} lat temu',
    other: '{count} roku temu',
  },
  inYears: {
    one: 'za {count} rok',
    few: 'za {count} lata',
    many: 'za {count} lat',
    other: 'za {count} roku',
  },
  yesterday: 'wczoraj',
  tomorrow: 'jutro',
};

export default time;
