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
  passwordHint: '{email} ya tiene una cuenta de Hovod. Introduce su contraseña para unirte.',
  passwordOf: 'Contraseña de {email}',
  wrongPassword: 'Contraseña incorrecta para esta cuenta.',
  otherAccount: 'Has iniciado sesión como {current}. Al aceptar, este navegador iniciará sesión como {invited}.',
  loadFailed: 'No se pudo cargar la invitación. Comprueba tu conexión e inténtalo de nuevo.',
};

export default invite;
