import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mėn.',
  exclTax: 'be mokesčių',
  featureEncoding: {
    one: 'Kodavimas per mėnesį: {count} min.',
    few: 'Kodavimas per mėnesį: {count} min.',
    other: 'Kodavimas per mėnesį: {count} min.',
  },
  featureAi: {
    one: 'DI per mėnesį: {count} min. (išklotinės, subtitrai, skyriai)',
    few: 'DI per mėnesį: {count} min. (išklotinės, subtitrai, skyriai)',
    other: 'DI per mėnesį: {count} min. (išklotinės, subtitrai, skyriai)',
  },
  featureStorage: {
    one: 'Saugyklos vieta: {count} GB',
    few: 'Saugyklos vieta: {count} GB',
    other: 'Saugyklos vieta: {count} GB',
  },
  featureMembers: {
    one: '{count} komandos narys',
    few: '{count} komandos nariai',
    other: '{count} komandos narių',
  },
  featureNoSeatLimit: 'Vietų skaičius neribojamas',
  featureApiKeys: {
    one: '{count} API raktas',
    few: '{count} API raktai',
    other: '{count} API raktų',
  },
  featureViews: 'Neribotos peržiūros ir pralaidumas',
  featureStreaming: 'Adaptyvusis HLS transliavimas iki 8K, leistuvas ir vieši puslapiai',
  featurePriority: 'Pirmenybinė pagalba',
  mostPopular: 'Populiariausias',
  selectPlan: 'Pasirinkti',
  choosePlan: 'Pasirinkite planą',
  selected: 'Pasirinkta',
  trialLine: {
    one: 'Nemokamas bandymas: {count} d. · reikia kortelės · galima bet kada atšaukti',
    few: 'Nemokamas bandymas: {count} d. · reikia kortelės · galima bet kada atšaukti',
    other: 'Nemokamas bandymas: {count} d. · reikia kortelės · galima bet kada atšaukti',
  },
  startTrial: 'Pradėti nemokamą bandymą',
};

export default plans;
