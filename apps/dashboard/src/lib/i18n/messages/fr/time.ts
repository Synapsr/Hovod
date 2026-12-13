import type { Messages } from '../../types.js';

const time: Messages<'time'> = {
  justNow: "à l'instant",
  minutesAgo: {
    one: 'il y a {count} minute',
    other: 'il y a {count} minutes',
  },
  inMinutes: {
    one: 'dans {count} minute',
    other: 'dans {count} minutes',
  },
  hoursAgo: {
    one: 'il y a {count} heure',
    other: 'il y a {count} heures',
  },
  inHours: {
    one: 'dans {count} heure',
    other: 'dans {count} heures',
  },
  daysAgo: {
    one: 'il y a {count} jour',
    other: 'il y a {count} jours',
  },
  inDays: {
    one: 'dans {count} jour',
    other: 'dans {count} jours',
  },
  monthsAgo: {
    one: 'il y a {count} mois',
    other: 'il y a {count} mois',
  },
  inMonths: {
    one: 'dans {count} mois',
    other: 'dans {count} mois',
  },
  yearsAgo: {
    one: 'il y a {count} an',
    other: 'il y a {count} ans',
  },
  inYears: {
    one: 'dans {count} an',
    other: 'dans {count} ans',
  },
  yesterday: 'hier',
  tomorrow: 'demain',
};

export default time;
