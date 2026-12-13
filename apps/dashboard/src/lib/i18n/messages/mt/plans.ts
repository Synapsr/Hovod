import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/xahar',
  exclTax: 'bla taxxa',
  featureEncoding: 'Minuti ta’ kodifikazzjoni fix-xahar: {n}',
  featureAi: 'Minuti tal-IA fix-xahar: {n} (traskrizzjonijiet, sottotitli, kapitli)',
  featureStorage: 'Spazju għall-ħażna: {n} GB',
  featureMembers: 'Membri tat-tim: {n}',
  featureApiKeys: 'Ċwievet tal-API: {n}',
  featureViews: 'Dehriet u bandwidth bla limitu',
  featureStreaming: 'Strimjar adattiv HLS sa 1080p, plejer u paġni pubbliċi',
  featurePriority: 'Appoġġ bi prijorità',
  mostPopular: 'L-aktar popolari',
  selectPlan: 'Agħżel',
  choosePlan: 'Agħżel pjan',
  selected: 'Magħżul',
  trialLine: 'Prova bla ħlas (jiem: {days}) · tinħtieġ kard · ikkanċella meta trid',
  startTrial: 'Ibda prova bla ħlas',
};

export default plans;
