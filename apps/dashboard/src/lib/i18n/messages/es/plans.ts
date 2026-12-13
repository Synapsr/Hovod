import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mes',
  exclTax: 'sin impuestos',
  featureEncoding: '{n} minutos de codificación al mes',
  featureAi: '{n} minutos de IA al mes (transcripciones, subtítulos, capítulos)',
  featureStorage: '{n} GB de almacenamiento',
  featureMembers: '{n} miembros del equipo',
  featureApiKeys: '{n} claves de API',
  featureViews: 'Visualizaciones y ancho de banda ilimitados',
  featureStreaming: 'Streaming HLS adaptativo hasta 1080p, reproductor y páginas públicas',
  featurePriority: 'Soporte prioritario',
  mostPopular: 'El más popular',
  selectPlan: 'Elegir',
  choosePlan: 'Elegir un plan',
  selected: 'Seleccionado',
  trialLine: 'Prueba gratuita de {days} días · tarjeta obligatoria · cancela cuando quieras',
  startTrial: 'Empezar la prueba gratuita',
};

export default plans;
