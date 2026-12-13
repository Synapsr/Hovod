import type { Messages } from '../../types.js';

const apiKeys: Messages<'apiKeys'> = {
  title: 'Claves API',
  subtitle: 'Crea y gestiona claves para el acceso programático',
  createKey: 'Crear clave',
  keyLimitReached: 'Límite de claves alcanzado',
  keysUsed: '{count} de {limit} claves usadas',
  keyCreated: 'Clave API creada',
  keyCreatedHint: 'Cópiala ahora \u2014 no se mostrará de nuevo.',
  noKeys: 'Sin claves API aún',
  noKeysHint: 'Crea tu primera clave para acceder a la API de forma programática',
  name: 'Nombre',
  key: 'Clave',
  created: 'Creada',
  lastUsed: 'Último uso',
  revoke: 'Revocar',
  revoking: 'Revocando...',
  createApiKey: 'Crear clave API',
  createKeyDesc: 'Dale un nombre descriptivo a tu clave para identificarla después.',
  keyNamePlaceholder: 'ej. "Servidor de producción"',
  revokeApiKey: 'Revocar clave API',
  revokeConfirm: '¿Estás seguro de que quieres revocar "{name}"?',
  revokeWarning: 'Cualquier aplicación que use esta clave perderá acceso inmediatamente.',
  failedLoad: 'Error al cargar las claves API',
  failedCreate: 'Error al crear la clave',
  failedRevoke: 'Error al revocar la clave',
  keyLimitPlan: 'Tu plan incluye {limit} claves de API.',
};

export default apiKeys;
