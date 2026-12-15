import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/kuu',
  exclTax: 'maksudeta',
  featureEncoding: {
    one: 'Kodeerimist kuus: {count} min',
    other: 'Kodeerimist kuus: {count} min',
  },
  featureAi: {
    one: 'Tehisintellekti kasutus kuus: {count} min (transkriptsioonid, subtiitrid, peatükid)',
    other: 'Tehisintellekti kasutus kuus: {count} min (transkriptsioonid, subtiitrid, peatükid)',
  },
  featureStorage: {
    one: '{count} GB salvestusruumi',
    other: '{count} GB salvestusruumi',
  },
  featureMembers: {
    one: '{count} tiimiliige',
    other: '{count} tiimiliiget',
  },
  featureNoSeatLimit: 'Kohtade arv pole piiratud',
  featureApiKeys: {
    one: '{count} API-võti',
    other: '{count} API-võtit',
  },
  featureViews: 'Piiramatu arv vaatamisi ja piiramatu ribalaius',
  featureStreaming: 'Kohanduv HLS-voog kuni 8K, pleier ja avalikud lehed',
  featurePriority: 'Eelisjärjekorras tugi',
  mostPopular: 'Populaarseim',
  selectPlan: 'Vali',
  choosePlan: 'Vali pakett',
  selected: 'Valitud',
  trialLine: {
    one: 'Tasuta prooviperiood: {count} päev · kaart on vajalik · tühistage igal ajal',
    other: 'Tasuta prooviperiood: {count} päeva · kaart on vajalik · tühistage igal ajal',
  },
  startTrial: 'Alusta tasuta prooviperioodi',
};

export default plans;
