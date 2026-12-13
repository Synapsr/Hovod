import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/md.',
  exclTax: 'ekskl. moms',
  featureEncoding: '{n} kodningsminutter pr. måned',
  featureAi: '{n} AI-minutter pr. måned (transskriptioner, undertekster, kapitler)',
  featureStorage: '{n} GB lagerplads',
  featureMembers: '{n} teammedlemmer',
  featureApiKeys: '{n} API-nøgler',
  featureViews: 'Ubegrænsede visninger og båndbredde',
  featureStreaming: 'Adaptiv HLS-streaming op til 1080p, afspiller og offentlige sider',
  featurePriority: 'Prioriteret support',
  mostPopular: 'Mest populær',
  selectPlan: 'Vælg',
  choosePlan: 'Vælg et abonnement',
  selected: 'Valgt',
  trialLine: '{days} dages gratis prøveperiode · kort påkrævet · opsig når som helst',
  startTrial: 'Start gratis prøveperiode',
};

export default plans;
