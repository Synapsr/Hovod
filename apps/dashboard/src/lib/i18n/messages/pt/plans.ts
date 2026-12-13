import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mês',
  exclTax: 's/ IVA',
  featureEncoding: '{n} minutos de codificação por mês',
  featureAi: '{n} minutos de IA por mês (transcrições, legendas, capítulos)',
  featureStorage: '{n} GB de armazenamento',
  featureMembers: '{n} membros da equipa',
  featureApiKeys: '{n} chaves de API',
  featureViews: 'Visualizações e largura de banda ilimitadas',
  featureStreaming: 'Streaming HLS adaptativo até 1080p, leitor e páginas públicas',
  featurePriority: 'Suporte prioritário',
  mostPopular: 'O mais popular',
  selectPlan: 'Escolher',
  choosePlan: 'Escolha um plano',
  selected: 'Selecionado',
  trialLine: 'Avaliação gratuita de {days} dias · cartão obrigatório · cancele quando quiser',
  startTrial: 'Iniciar avaliação gratuita',
};

export default plans;
