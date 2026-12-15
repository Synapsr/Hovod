import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mesec',
  exclTax: 'brez DDV',
  featureEncoding: {
    one: '{count} minuta kodiranja na mesec',
    two: '{count} minuti kodiranja na mesec',
    few: '{count} minute kodiranja na mesec',
    other: '{count} minut kodiranja na mesec',
  },
  featureAi: {
    one: '{count} minuta AI na mesec (prepisi, podnapisi, poglavja)',
    two: '{count} minuti AI na mesec (prepisi, podnapisi, poglavja)',
    few: '{count} minute AI na mesec (prepisi, podnapisi, poglavja)',
    other: '{count} minut AI na mesec (prepisi, podnapisi, poglavja)',
  },
  featureStorage: {
    one: '{count} GB shrambe',
    two: '{count} GB shrambe',
    few: '{count} GB shrambe',
    other: '{count} GB shrambe',
  },
  featureMembers: {
    one: '{count} član ekipe',
    two: '{count} člana ekipe',
    few: '{count} člani ekipe',
    other: '{count} članov ekipe',
  },
  featureNoSeatLimit: 'Brez omejitve mest',
  featureApiKeys: {
    one: '{count} ključ API',
    two: '{count} ključa API',
    few: '{count} ključi API',
    other: '{count} ključev API',
  },
  featureViews: 'Neomejeno ogledov in prenosa podatkov',
  featureStreaming: 'Prilagodljivo pretakanje HLS do 8K, predvajalnik in javne strani',
  featurePriority: 'Prednostna podpora',
  mostPopular: 'Najbolj priljubljen',
  selectPlan: 'Izberi',
  choosePlan: 'Izberite paket',
  selected: 'Izbrano',
  trialLine: {
    one: '{count}-dnevni brezplačni preizkus · potrebna kartica · preklic kadar koli',
    two: '{count}-dnevni brezplačni preizkus · potrebna kartica · preklic kadar koli',
    few: '{count}-dnevni brezplačni preizkus · potrebna kartica · preklic kadar koli',
    other: '{count}-dnevni brezplačni preizkus · potrebna kartica · preklic kadar koli',
  },
  startTrial: 'Začni brezplačni preizkus',
};

export default plans;
