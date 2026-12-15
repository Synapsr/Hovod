import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mēn.',
  exclTax: 'bez nodokļiem',
  featureEncoding: {
    zero: 'Kodēšana mēnesī: {count} min',
    one: 'Kodēšana mēnesī: {count} min',
    other: 'Kodēšana mēnesī: {count} min',
  },
  featureAi: {
    zero: 'MI mēnesī: {count} min (transkripti, subtitri, nodaļas)',
    one: 'MI mēnesī: {count} min (transkripti, subtitri, nodaļas)',
    other: 'MI mēnesī: {count} min (transkripti, subtitri, nodaļas)',
  },
  featureStorage: {
    zero: 'Krātuve: {count} GB',
    one: 'Krātuve: {count} GB',
    other: 'Krātuve: {count} GB',
  },
  featureMembers: {
    zero: '{count} komandas dalībnieku',
    one: '{count} komandas dalībnieks',
    other: '{count} komandas dalībnieki',
  },
  featureNoSeatLimit: 'Bez vietu ierobežojuma',
  featureApiKeys: {
    zero: '{count} API atslēgu',
    one: '{count} API atslēga',
    other: '{count} API atslēgas',
  },
  featureViews: 'Neierobežoti skatījumi un joslas platums',
  featureStreaming: 'Adaptīva HLS straumēšana līdz 8K, atskaņotājs un publiskās lapas',
  featurePriority: 'Prioritārs atbalsts',
  mostPopular: 'Populārākais',
  selectPlan: 'Izvēlēties',
  choosePlan: 'Izvēlieties plānu',
  selected: 'Izvēlēts',
  trialLine: {
    zero: 'Bezmaksas izmēģinājums: {count} d. · nepieciešama karte · var atcelt jebkurā brīdī',
    one: 'Bezmaksas izmēģinājums: {count} d. · nepieciešama karte · var atcelt jebkurā brīdī',
    other: 'Bezmaksas izmēģinājums: {count} d. · nepieciešama karte · var atcelt jebkurā brīdī',
  },
  startTrial: 'Sākt bezmaksas izmēģinājumu',
};

export default plans;
