import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/md.',
  exclTax: 'ekskl. moms',
  featureEncoding: {
    one: '{count} kodningsminut pr. måned',
    other: '{count} kodningsminutter pr. måned',
  },
  featureAi: {
    one: '{count} AI-minut pr. måned (transskriptioner, undertekster, kapitler)',
    other: '{count} AI-minutter pr. måned (transskriptioner, undertekster, kapitler)',
  },
  featureStorage: {
    one: '{count} GB lagerplads',
    other: '{count} GB lagerplads',
  },
  featureMembers: {
    one: '{count} teammedlem',
    other: '{count} teammedlemmer',
  },
  featureNoSeatLimit: 'Ingen grænse for pladser',
  featureApiKeys: {
    one: '{count} API-nøgle',
    other: '{count} API-nøgler',
  },
  featureViews: 'Ubegrænsede visninger og båndbredde',
  featureStreaming: 'Adaptiv HLS-streaming op til 8K, afspiller og offentlige sider',
  featurePriority: 'Prioriteret support',
  mostPopular: 'Mest populær',
  selectPlan: 'Vælg',
  choosePlan: 'Vælg et abonnement',
  selected: 'Valgt',
  trialLine: {
    one: '{count} dags gratis prøveperiode · kort påkrævet · opsig når som helst',
    other: '{count} dages gratis prøveperiode · kort påkrævet · opsig når som helst',
  },
  startTrial: 'Start gratis prøveperiode',
};

export default plans;
