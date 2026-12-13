import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizaciones',
  orgName: 'Nombre de la organización',
  createOrg: 'Crear organización',
  failedCreateOrg: 'Error al crear la organización',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'No se pudieron cargar las organizaciones',
  ownSubscription: 'Cada organización se factura por separado.',
  continueToPayment: 'Continuar al pago',
  switchOrg: 'Cambiar de organización',
};

export default orgs;
