import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Restablecer tu contraseña',
  forgotBody: 'Introduce tu correo y te enviaremos un enlace para restablecerla.',
  sendLink: 'Enviar enlace',
  sending: 'Enviando...',
  sentTitle: 'Revisa tu bandeja de entrada',
  sentBody: 'Si existe una cuenta para {email}, el enlace ya está en camino.',
  noEmailTitle: 'El correo no está configurado en este servidor',
  noEmailHint: 'El comando muestra un enlace de un solo uso válido durante una hora. ¿Hovod se ejecuta desde el código fuente? Usa node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Este servidor no puede enviar correos, así que el enlace debe crearlo su administrador con este comando:',
  noEmailYourEmail: 'Tu correo (se añade al comando)',
  noEmailCommand: 'Comando para el administrador del servidor',
  sentHelp: '¿Nada después de unos minutos? Revisa la carpeta de spam o prueba con otra dirección.',
  tryAnotherEmail: 'Usar otro correo',
  resetBody: 'Elige una nueva contraseña para tu cuenta de Hovod.',
  requestNewLink: 'Solicitar un nuevo enlace',
};

export default password;
