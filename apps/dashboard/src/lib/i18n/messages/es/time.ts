import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: 'ahora mismo',
  minutesAgo: {
    one: 'hace {count} minuto',
    other: 'hace {count} minutos',
  },
  inMinutes: {
    one: 'dentro de {count} minuto',
    other: 'dentro de {count} minutos',
  },
  hoursAgo: {
    one: 'hace {count} hora',
    other: 'hace {count} horas',
  },
  inHours: {
    one: 'dentro de {count} hora',
    other: 'dentro de {count} horas',
  },
  daysAgo: {
    one: 'hace {count} día',
    other: 'hace {count} días',
  },
  inDays: {
    one: 'dentro de {count} día',
    other: 'dentro de {count} días',
  },
  monthsAgo: {
    one: 'hace {count} mes',
    other: 'hace {count} meses',
  },
  inMonths: {
    one: 'dentro de {count} mes',
    other: 'dentro de {count} meses',
  },
  yearsAgo: {
    one: 'hace {count} año',
    other: 'hace {count} años',
  },
  inYears: {
    one: 'dentro de {count} año',
    other: 'dentro de {count} años',
  },
  yesterday: 'ayer',
  tomorrow: 'mañana',
};

export default time;
