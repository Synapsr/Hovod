import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mån',
  exclTax: 'exkl. moms',
  featureEncoding: '{n} kodningsminuter per månad',
  featureAi: '{n} AI-minuter per månad (transkriptioner, undertexter, kapitel)',
  featureStorage: '{n} GB lagring',
  featureMembers: '{n} teammedlemmar',
  featureApiKeys: '{n} API-nycklar',
  featureViews: 'Obegränsat antal visningar och obegränsad bandbredd',
  featureStreaming: 'Adaptiv HLS-streaming upp till 1080p, spelare och offentliga sidor',
  featurePriority: 'Prioriterad support',
  mostPopular: 'Populärast',
  selectPlan: 'Välj',
  choosePlan: 'Välj en plan',
  selected: 'Vald',
  trialLine: '{days} dagars gratis provperiod · kort krävs · avsluta när du vill',
  startTrial: 'Starta gratis provperiod',
};

export default plans;
