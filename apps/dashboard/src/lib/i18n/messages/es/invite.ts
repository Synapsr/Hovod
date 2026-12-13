import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Te han invitado',
  joinOrg: 'Únete a {org} en Hovod',
  invitedAs: 'Invitación para {email}',
  accept: 'Aceptar invitación',
  accepting: 'Uniéndote...',
  createAccountHint: 'Elige un nombre y una contraseña para crear tu cuenta.',
  signInHint: 'Ya tienes una cuenta de Hovod: al aceptar se añadirá esta organización.',
  invalid: 'Esta invitación no es válida o ha caducado.',
  loading: 'Cargando invitación...',
  failedAccept: 'No se pudo aceptar la invitación',
};

export default invite;
