import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/hó',
  exclTax: 'adó nélkül',
  featureEncoding: {
    one: 'Havi {count} perc kódolás',
    other: 'Havi {count} perc kódolás',
  },
  featureAi: {
    one: 'Havi {count} perc MI-feldolgozás (átiratok, feliratok, fejezetek)',
    other: 'Havi {count} perc MI-feldolgozás (átiratok, feliratok, fejezetek)',
  },
  featureStorage: {
    one: '{count} GB tárhely',
    other: '{count} GB tárhely',
  },
  featureMembers: {
    one: '{count} csapattag',
    other: '{count} csapattag',
  },
  featureNoSeatLimit: 'Nincs helykorlát',
  featureApiKeys: {
    one: '{count} API-kulcs',
    other: '{count} API-kulcs',
  },
  featureViews: 'Korlátlan megtekintés és sávszélesség',
  featureStreaming: 'Adaptív HLS-streamelés 8K felbontásig, lejátszó és nyilvános oldalak',
  featurePriority: 'Kiemelt támogatás',
  mostPopular: 'Legnépszerűbb',
  selectPlan: 'Kiválasztás',
  choosePlan: 'Csomagválasztás',
  selected: 'Kiválasztva',
  trialLine: {
    one: '{count} napos ingyenes próba · bankkártya szükséges · bármikor lemondható',
    other: '{count} napos ingyenes próba · bankkártya szükséges · bármikor lemondható',
  },
  startTrial: 'Ingyenes próba indítása',
};

export default plans;
