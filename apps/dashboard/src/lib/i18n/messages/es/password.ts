import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Restablecer tu contraseña',
  forgotBody: 'Introduce tu correo y te enviaremos un enlace para restablecerla.',
  sendLink: 'Enviar enlace',
  sending: 'Enviando...',
  sentTitle: 'Revisa tu bandeja de entrada',
  sentBody: 'Si existe una cuenta para {email}, el enlace ya está en camino.',
  noEmailTitle: 'El correo no está configurado en este servidor',
  noEmailHint: 'Un administrador puede generar un enlace de un solo uso en el servidor con: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Elige una nueva contraseña',
  newPassword: 'Nueva contraseña',
  confirmPassword: 'Confirmar contraseña',
  mismatch: 'Las dos contraseñas no coinciden.',
  updateCta: 'Actualizar contraseña',
  updating: 'Actualizando...',
  doneTitle: 'Contraseña actualizada',
  doneBody: 'Ya puedes iniciar sesión con tu nueva contraseña.',
  invalidToken: 'Este enlace no es válido o ha caducado.',
  backToSignIn: 'Volver al inicio de sesión',
};

export default password;
