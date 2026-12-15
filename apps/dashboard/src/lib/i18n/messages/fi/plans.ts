import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/kk',
  exclTax: 'alv 0 %',
  featureEncoding: {
    one: '{count} koodausminuutti kuukaudessa',
    other: '{count} koodausminuuttia kuukaudessa',
  },
  featureAi: {
    one: '{count} tekoälyminuutti kuukaudessa (litteroinnit, tekstitykset, luvut)',
    other: '{count} tekoälyminuuttia kuukaudessa (litteroinnit, tekstitykset, luvut)',
  },
  featureStorage: {
    one: '{count} GB tallennustilaa',
    other: '{count} GB tallennustilaa',
  },
  featureMembers: {
    one: '{count} tiimin jäsen',
    other: '{count} tiimin jäsentä',
  },
  featureNoSeatLimit: 'Ei paikkarajaa',
  featureApiKeys: {
    one: '{count} API-avain',
    other: '{count} API-avainta',
  },
  featureViews: 'Rajattomasti katselukertoja ja kaistanleveyttä',
  featureStreaming: 'Mukautuva HLS-suoratoisto 8K:hon asti, soitin ja julkiset sivut',
  featurePriority: 'Ensisijainen tuki',
  mostPopular: 'Suosituin',
  selectPlan: 'Valitse',
  choosePlan: 'Valitse paketti',
  selected: 'Valittu',
  trialLine: {
    one: '{count} päivän ilmainen kokeilu · kortti vaaditaan · peru milloin tahansa',
    other: '{count} päivän ilmainen kokeilu · kortti vaaditaan · peru milloin tahansa',
  },
  startTrial: 'Aloita ilmainen kokeilu',
};

export default plans;
