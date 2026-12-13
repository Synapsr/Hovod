import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'issa stess',
  minutesAgo: {
    one: '{count} minuta ilu',
    two: '{count} minuti ilu',
    few: '{count} minuti ilu',
    many: '{count}-il minuta ilu',
    other: '{count} minuta ilu',
  },
  inMinutes: {
    one: 'fi żmien {count} minuta',
    two: 'fi żmien {count} minuti',
    few: 'fi żmien {count} minuti',
    many: 'fi żmien {count}-il minuta',
    other: 'fi żmien {count} minuta',
  },
  hoursAgo: {
    one: '{count} siegħa ilu',
    two: '{count} sigħat ilu',
    few: '{count} sigħat ilu',
    many: '{count}-il siegħa ilu',
    other: '{count} siegħa ilu',
  },
  inHours: {
    one: 'fi żmien {count} siegħa',
    two: 'fi żmien {count} sigħat',
    few: 'fi żmien {count} sigħat',
    many: 'fi żmien {count}-il siegħa',
    other: 'fi żmien {count} siegħa',
  },
  daysAgo: {
    one: '{count} jum ilu',
    two: '{count} ijiem ilu',
    few: '{count} ijiem ilu',
    many: '{count}-il jum ilu',
    other: '{count} jum ilu',
  },
  inDays: {
    one: 'fi żmien {count} jum',
    two: 'fi żmien {count} ijiem',
    few: 'fi żmien {count} ijiem',
    many: 'fi żmien {count}-il jum',
    other: 'fi żmien {count} jum',
  },
  monthsAgo: {
    one: '{count} xahar ilu',
    two: '{count} xhur ilu',
    few: '{count} xhur ilu',
    many: '{count}-il xahar ilu',
    other: '{count} xahar ilu',
  },
  inMonths: {
    one: 'fi żmien {count} xahar',
    two: 'fi żmien {count} xhur',
    few: 'fi żmien {count} xhur',
    many: 'fi żmien {count}-il xahar',
    other: 'fi żmien {count} xahar',
  },
  yearsAgo: {
    one: '{count} sena ilu',
    two: '{count} snin ilu',
    few: '{count} snin ilu',
    many: '{count}-il sena ilu',
    other: '{count} sena ilu',
  },
  inYears: {
    one: 'fi żmien {count} sena',
    two: 'fi żmien {count} snin',
    few: 'fi żmien {count} snin',
    many: 'fi żmien {count}-il sena',
    other: 'fi żmien {count} sena',
  },
  yesterday: 'ilbieraħ',
  tomorrow: 'għada',
};

export default time;
