import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/kuu',
  exclTax: 'maksudeta',
  featureEncoding: 'Kodeerimist kuus: {n} min',
  featureAi: 'Tehisintellekti kasutus kuus: {n} min (transkriptsioonid, subtiitrid, peatükid)',
  featureStorage: '{n} GB salvestusruumi',
  featureMembers: 'Tiimiliikmeid: {n}',
  featureApiKeys: 'API-võtmeid: {n}',
  featureViews: 'Piiramatu arv vaatamisi ja piiramatu ribalaius',
  featureStreaming: 'Kohanduv HLS-voog kuni 1080p, pleier ja avalikud lehed',
  featurePriority: 'Eelisjärjekorras tugi',
  mostPopular: 'Populaarseim',
  selectPlan: 'Vali',
  choosePlan: 'Vali pakett',
  selected: 'Valitud',
  trialLine: 'Tasuta prooviperiood: {days} päeva · kaart on vajalik · tühistage igal ajal',
  startTrial: 'Alusta tasuta prooviperioodi',
};

export default plans;
