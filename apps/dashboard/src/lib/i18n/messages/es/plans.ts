import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mes',
  exclTax: 'sin impuestos',
  featureEncoding: {
    one: '{count} minuto de codificación al mes',
    other: '{count} minutos de codificación al mes',
  },
  featureAi: {
    one: '{count} minuto de IA al mes (transcripciones, subtítulos, capítulos)',
    other: '{count} minutos de IA al mes (transcripciones, subtítulos, capítulos)',
  },
  featureStorage: {
    one: '{count} GB de almacenamiento',
    other: '{count} GB de almacenamiento',
  },
  featureMembers: {
    one: '{count} miembro del equipo',
    other: '{count} miembros del equipo',
  },
  featureNoSeatLimit: 'Sin límite de plazas',
  featureApiKeys: {
    one: '{count} clave de API',
    other: '{count} claves de API',
  },
  featureViews: 'Visualizaciones y ancho de banda ilimitados',
  featureStreaming: 'Streaming HLS adaptativo hasta 8K, reproductor y páginas públicas',
  featurePriority: 'Soporte prioritario',
  mostPopular: 'El más popular',
  selectPlan: 'Elegir',
  choosePlan: 'Elegir un plan',
  selected: 'Seleccionado',
  trialLine: {
    one: 'Prueba gratuita de {count} día · tarjeta obligatoria · cancela cuando quieras',
    other: 'Prueba gratuita de {count} días · tarjeta obligatoria · cancela cuando quieras',
  },
  startTrial: 'Empezar la prueba gratuita',
};

export default plans;
