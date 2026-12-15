import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/xahar',
  exclTax: 'bla taxxa',
  featureEncoding: {
    one: '{count} minuta ta’ kodifikazzjoni fix-xahar',
    two: '{count} minuti ta’ kodifikazzjoni fix-xahar',
    few: '{count} minuti ta’ kodifikazzjoni fix-xahar',
    many: '{count}-il minuta ta’ kodifikazzjoni fix-xahar',
    other: '{count} minuta ta’ kodifikazzjoni fix-xahar',
  },
  featureAi: {
    one: '{count} minuta tal-IA fix-xahar (traskrizzjonijiet, sottotitli, kapitli)',
    two: '{count} minuti tal-IA fix-xahar (traskrizzjonijiet, sottotitli, kapitli)',
    few: '{count} minuti tal-IA fix-xahar (traskrizzjonijiet, sottotitli, kapitli)',
    many: '{count}-il minuta tal-IA fix-xahar (traskrizzjonijiet, sottotitli, kapitli)',
    other: '{count} minuta tal-IA fix-xahar (traskrizzjonijiet, sottotitli, kapitli)',
  },
  featureStorage: {
    one: 'Spazju għall-ħażna: {count} GB',
    two: 'Spazju għall-ħażna: {count} GB',
    few: 'Spazju għall-ħażna: {count} GB',
    many: 'Spazju għall-ħażna: {count} GB',
    other: 'Spazju għall-ħażna: {count} GB',
  },
  featureMembers: {
    one: '{count} membru tat-tim',
    two: '{count} membri tat-tim',
    few: '{count} membri tat-tim',
    many: '{count}-il membru tat-tim',
    other: '{count} membru tat-tim',
  },
  featureNoSeatLimit: 'L-ebda limitu ta’ postijiet',
  featureApiKeys: {
    one: '{count} ċavetta tal-API',
    two: '{count} ċwievet tal-API',
    few: '{count} ċwievet tal-API',
    many: '{count}-il ċavetta tal-API',
    other: '{count} ċavetta tal-API',
  },
  featureViews: 'Dehriet u bandwidth bla limitu',
  featureStreaming: 'Strimjar adattiv HLS sa 8K, plejer u paġni pubbliċi',
  featurePriority: 'Appoġġ bi prijorità',
  mostPopular: 'L-aktar popolari',
  selectPlan: 'Agħżel',
  choosePlan: 'Agħżel pjan',
  selected: 'Magħżul',
  trialLine: {
    one: 'Prova bla ħlas ta’ {count} jum · tinħtieġ kard · ikkanċella meta trid',
    two: 'Prova bla ħlas ta’ {count} ijiem · tinħtieġ kard · ikkanċella meta trid',
    few: 'Prova bla ħlas ta’ {count} ijiem · tinħtieġ kard · ikkanċella meta trid',
    many: 'Prova bla ħlas ta’ {count}-il jum · tinħtieġ kard · ikkanċella meta trid',
    other: 'Prova bla ħlas ta’ {count} jum · tinħtieġ kard · ikkanċella meta trid',
  },
  startTrial: 'Ibda prova bla ħlas',
};

export default plans;
