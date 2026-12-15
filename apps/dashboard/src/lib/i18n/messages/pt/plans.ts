import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mês',
  exclTax: 's/ IVA',
  featureEncoding: {
    one: '{count} minuto de codificação por mês',
    other: '{count} minutos de codificação por mês',
  },
  featureAi: {
    one: '{count} minuto de IA por mês (transcrições, legendas, capítulos)',
    other: '{count} minutos de IA por mês (transcrições, legendas, capítulos)',
  },
  featureStorage: {
    one: '{count} GB de armazenamento',
    other: '{count} GB de armazenamento',
  },
  featureMembers: {
    one: '{count} membro da equipa',
    other: '{count} membros da equipa',
  },
  featureNoSeatLimit: 'Sem limite de lugares',
  featureApiKeys: {
    one: '{count} chave de API',
    other: '{count} chaves de API',
  },
  featureViews: 'Visualizações e largura de banda ilimitadas',
  featureStreaming: 'Streaming HLS adaptativo até 8K, leitor e páginas públicas',
  featurePriority: 'Suporte prioritário',
  mostPopular: 'O mais popular',
  selectPlan: 'Escolher',
  choosePlan: 'Escolha um plano',
  selected: 'Selecionado',
  trialLine: {
    one: 'Avaliação gratuita de {count} dia · cartão obrigatório · cancele quando quiser',
    other: 'Avaliação gratuita de {count} dias · cartão obrigatório · cancele quando quiser',
  },
  startTrial: 'Iniciar avaliação gratuita',
};

export default plans;
