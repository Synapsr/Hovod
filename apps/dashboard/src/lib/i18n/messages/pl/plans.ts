import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mies.',
  exclTax: 'netto',
  featureEncoding: '{n} minut kodowania miesięcznie',
  featureAi: '{n} minut AI miesięcznie (transkrypcje, napisy, rozdziały)',
  featureStorage: '{n} GB przestrzeni dyskowej',
  featureMembers: '{n} członków zespołu',
  featureApiKeys: '{n} kluczy API',
  featureViews: 'Nielimitowane wyświetlenia i transfer',
  featureStreaming: 'Adaptacyjny streaming HLS do 1080p, odtwarzacz i strony publiczne',
  featurePriority: 'Priorytetowe wsparcie',
  mostPopular: 'Najpopularniejszy',
  selectPlan: 'Wybierz',
  choosePlan: 'Wybierz plan',
  selected: 'Wybrany',
  trialLine: '{days}-dniowy bezpłatny okres próbny · wymagana karta · anuluj w dowolnym momencie',
  startTrial: 'Rozpocznij okres próbny',
};

export default plans;
