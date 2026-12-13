import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/kk',
  exclTax: 'alv 0 %',
  featureEncoding: '{n} koodausminuuttia kuukaudessa',
  featureAi: '{n} tekoälyminuuttia kuukaudessa (litteroinnit, tekstitykset, luvut)',
  featureStorage: '{n} GB tallennustilaa',
  featureMembers: '{n} tiimin jäsentä',
  featureApiKeys: '{n} API-avainta',
  featureViews: 'Rajattomasti katselukertoja ja kaistanleveyttä',
  featureStreaming: 'Mukautuva HLS-suoratoisto 1080p:hen asti, soitin ja julkiset sivut',
  featurePriority: 'Ensisijainen tuki',
  mostPopular: 'Suosituin',
  selectPlan: 'Valitse',
  choosePlan: 'Valitse paketti',
  selected: 'Valittu',
  trialLine: '{days} päivän ilmainen kokeilu · kortti vaaditaan · peru milloin tahansa',
  startTrial: 'Aloita ilmainen kokeilu',
};

export default plans;
