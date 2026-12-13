import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mēn.',
  exclTax: 'bez nodokļiem',
  featureEncoding: 'Kodēšana mēnesī: {n} min',
  featureAi: 'MI mēnesī: {n} min (transkripti, subtitri, nodaļas)',
  featureStorage: 'Krātuve: {n} GB',
  featureMembers: 'Komandas dalībnieki: {n}',
  featureApiKeys: 'API atslēgas: {n}',
  featureViews: 'Neierobežoti skatījumi un joslas platums',
  featureStreaming: 'Adaptīva HLS straumēšana līdz 1080p, atskaņotājs un publiskās lapas',
  featurePriority: 'Prioritārs atbalsts',
  mostPopular: 'Populārākais',
  selectPlan: 'Izvēlēties',
  choosePlan: 'Izvēlieties plānu',
  selected: 'Izvēlēts',
  trialLine: 'Bezmaksas izmēģinājums: {days} d. · nepieciešama karte · var atcelt jebkurā brīdī',
  startTrial: 'Sākt bezmaksas izmēģinājumu',
};

export default plans;
