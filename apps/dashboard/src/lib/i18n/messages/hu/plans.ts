import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/hó',
  exclTax: 'adó nélkül',
  featureEncoding: 'Havi {n} perc kódolás',
  featureAi: 'Havi {n} perc MI-feldolgozás (átiratok, feliratok, fejezetek)',
  featureStorage: '{n} GB tárhely',
  featureMembers: '{n} csapattag',
  featureApiKeys: '{n} API-kulcs',
  featureViews: 'Korlátlan megtekintés és sávszélesség',
  featureStreaming: 'Adaptív HLS-streamelés 1080p felbontásig, lejátszó és nyilvános oldalak',
  featurePriority: 'Kiemelt támogatás',
  mostPopular: 'Legnépszerűbb',
  selectPlan: 'Kiválasztás',
  choosePlan: 'Csomagválasztás',
  selected: 'Kiválasztva',
  trialLine: '{days} napos ingyenes próba · bankkártya szükséges · bármikor lemondható',
  startTrial: 'Ingyenes próba indítása',
};

export default plans;
