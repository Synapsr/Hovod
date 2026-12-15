import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mån',
  exclTax: 'exkl. moms',
  featureEncoding: {
    one: '{count} kodningsminut per månad',
    other: '{count} kodningsminuter per månad',
  },
  featureAi: {
    one: '{count} AI-minut per månad (transkriptioner, undertexter, kapitel)',
    other: '{count} AI-minuter per månad (transkriptioner, undertexter, kapitel)',
  },
  featureStorage: {
    one: '{count} GB lagring',
    other: '{count} GB lagring',
  },
  featureMembers: {
    one: '{count} teammedlem',
    other: '{count} teammedlemmar',
  },
  featureNoSeatLimit: 'Ingen platsgräns',
  featureApiKeys: {
    one: '{count} API-nyckel',
    other: '{count} API-nycklar',
  },
  featureViews: 'Obegränsat antal visningar och obegränsad bandbredd',
  featureStreaming: 'Adaptiv HLS-streaming upp till 8K, spelare och offentliga sidor',
  featurePriority: 'Prioriterad support',
  mostPopular: 'Populärast',
  selectPlan: 'Välj',
  choosePlan: 'Välj en plan',
  selected: 'Vald',
  trialLine: {
    one: '{count} dags gratis provperiod · kort krävs · avsluta när du vill',
    other: '{count} dagars gratis provperiod · kort krävs · avsluta när du vill',
  },
  startTrial: 'Starta gratis provperiod',
};

export default plans;
