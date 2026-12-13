import type { Messages } from '../../types.js';

const apiKeys: Messages<'apiKeys'> = {
  title: 'API-Schlüssel',
  subtitle: 'Erstellen und verwalten Sie Schlüssel für den programmatischen Zugriff',
  createKey: 'Schlüssel erstellen',
  keyLimitReached: 'Schlüssel-Limit erreicht',
  keysUsed: '{count} von {limit} Schlüsseln verwendet',
  keyCreated: 'API-Schlüssel erstellt',
  keyCreatedHint: 'Kopieren Sie ihn jetzt \u2014 er wird nicht erneut angezeigt.',
  noKeys: 'Noch keine API-Schlüssel',
  noKeysHint: 'Erstellen Sie Ihren ersten Schlüssel für den programmatischen API-Zugriff',
  name: 'Name',
  key: 'Schlüssel',
  created: 'Erstellt am',
  lastUsed: 'Zuletzt verwendet',
  revoke: 'Widerrufen',
  revoking: 'Widerrufen...',
  createApiKey: 'API-Schlüssel erstellen',
  createKeyDesc: 'Geben Sie Ihrem Schlüssel einen beschreibenden Namen, damit Sie ihn später identifizieren können.',
  keyNamePlaceholder: 'z. B. „Produktionsserver"',
  revokeApiKey: 'API-Schlüssel widerrufen',
  revokeConfirm: 'Möchten Sie „{name}" wirklich widerrufen?',
  revokeWarning: 'Alle Anwendungen, die diesen Schlüssel verwenden, verlieren sofort den Zugriff.',
  failedLoad: 'API-Schlüssel konnten nicht geladen werden',
  failedCreate: 'Schlüssel konnte nicht erstellt werden',
  failedRevoke: 'Schlüssel konnte nicht widerrufen werden',
  keyLimitPlan: 'Ihr Tarif umfasst {limit} API-Schlüssel.',
};

export default apiKeys;
