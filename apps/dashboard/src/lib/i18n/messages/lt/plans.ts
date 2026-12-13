import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mėn.',
  exclTax: 'be mokesčių',
  featureEncoding: 'Kodavimas per mėnesį: {n} min.',
  featureAi: 'DI per mėnesį: {n} min. (išklotinės, subtitrai, skyriai)',
  featureStorage: 'Saugyklos vieta: {n} GB',
  featureMembers: 'Komandos narių: {n}',
  featureApiKeys: 'API raktų: {n}',
  featureViews: 'Neribotos peržiūros ir pralaidumas',
  featureStreaming: 'Adaptyvusis HLS transliavimas iki 1080p, leistuvas ir vieši puslapiai',
  featurePriority: 'Pirmenybinė pagalba',
  mostPopular: 'Populiariausias',
  selectPlan: 'Pasirinkti',
  choosePlan: 'Pasirinkite planą',
  selected: 'Pasirinkta',
  trialLine: 'Nemokamas bandymas: {days} d. · reikia kortelės · galima bet kada atšaukti',
  startTrial: 'Pradėti nemokamą bandymą',
};

export default plans;
