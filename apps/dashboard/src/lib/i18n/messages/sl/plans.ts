import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mesec',
  exclTax: 'brez DDV',
  featureEncoding: '{n} minut kodiranja na mesec',
  featureAi: '{n} minut AI na mesec (prepisi, podnapisi, poglavja)',
  featureStorage: '{n} GB shrambe',
  featureMembers: '{n} članov ekipe',
  featureApiKeys: '{n} ključev API',
  featureViews: 'Neomejeno ogledov in prenosa podatkov',
  featureStreaming: 'Prilagodljivo pretakanje HLS do 1080p, predvajalnik in javne strani',
  featurePriority: 'Prednostna podpora',
  mostPopular: 'Najbolj priljubljen',
  selectPlan: 'Izberi',
  choosePlan: 'Izberite paket',
  selected: 'Izbrano',
  trialLine: '{days}-dnevni brezplačni preizkus · potrebna kartica · preklic kadar koli',
  startTrial: 'Začni brezplačni preizkus',
};

export default plans;
