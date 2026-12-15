import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mies.',
  exclTax: 'netto',
  featureEncoding: {
    one: '{count} minuta kodowania miesięcznie',
    few: '{count} minuty kodowania miesięcznie',
    many: '{count} minut kodowania miesięcznie',
    other: '{count} minuty kodowania miesięcznie',
  },
  featureAi: {
    one: '{count} minuta AI miesięcznie (transkrypcje, napisy, rozdziały)',
    few: '{count} minuty AI miesięcznie (transkrypcje, napisy, rozdziały)',
    many: '{count} minut AI miesięcznie (transkrypcje, napisy, rozdziały)',
    other: '{count} minuty AI miesięcznie (transkrypcje, napisy, rozdziały)',
  },
  featureStorage: {
    one: '{count} GB przestrzeni dyskowej',
    few: '{count} GB przestrzeni dyskowej',
    many: '{count} GB przestrzeni dyskowej',
    other: '{count} GB przestrzeni dyskowej',
  },
  featureMembers: {
    one: '{count} członek zespołu',
    few: '{count} członków zespołu',
    many: '{count} członków zespołu',
    other: '{count} członka zespołu',
  },
  featureNoSeatLimit: 'Bez limitu miejsc',
  featureApiKeys: {
    one: '{count} klucz API',
    few: '{count} klucze API',
    many: '{count} kluczy API',
    other: '{count} klucza API',
  },
  featureViews: 'Nielimitowane wyświetlenia i transfer',
  featureStreaming: 'Adaptacyjny streaming HLS do 8K, odtwarzacz i strony publiczne',
  featurePriority: 'Priorytetowe wsparcie',
  mostPopular: 'Najpopularniejszy',
  selectPlan: 'Wybierz',
  choosePlan: 'Wybierz plan',
  selected: 'Wybrany',
  trialLine: {
    one: '{count}-dniowy bezpłatny okres próbny · wymagana karta · anuluj w dowolnym momencie',
    few: '{count}-dniowy bezpłatny okres próbny · wymagana karta · anuluj w dowolnym momencie',
    many: '{count}-dniowy bezpłatny okres próbny · wymagana karta · anuluj w dowolnym momencie',
    other: '{count}-dniowy bezpłatny okres próbny · wymagana karta · anuluj w dowolnym momencie',
  },
  startTrial: 'Rozpocznij okres próbny',
};

export default plans;
