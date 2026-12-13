import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mí',
  exclTax: 'gan cháin',
  featureEncoding: 'Nóiméid ionchódaithe sa mhí: {n}',
  featureAi: 'Nóiméid IS sa mhí: {n} (tras-scríbhinní, fotheidil, caibidlí)',
  featureStorage: 'Stóras: {n} GB',
  featureMembers: 'Baill foirne: {n}',
  featureApiKeys: 'Eochracha API: {n}',
  featureViews: 'Amhairc agus bandaleithead gan teorainn',
  featureStreaming: 'Sruthú oiriúnaitheach HLS suas le 1080p, seinnteoir agus leathanaigh phoiblí',
  featurePriority: 'Tacaíocht tosaíochta',
  mostPopular: 'Is mó tóir',
  selectPlan: 'Roghnaigh',
  choosePlan: 'Roghnaigh plean',
  selected: 'Roghnaithe',
  trialLine: 'Triail saor in aisce (laethanta: {days}) · cárta de dhíth · cealaigh am ar bith',
  startTrial: 'Tosaigh triail saor in aisce',
};

export default plans;
