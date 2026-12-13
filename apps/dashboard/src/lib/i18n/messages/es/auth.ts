import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Iniciar sesión',
  signUp: 'Registrarse',
  createAccount: 'Crear cuenta',
  createYourAccount: 'Crea tu cuenta',
  signingIn: 'Iniciando sesión...',
  creatingAccount: 'Creando cuenta...',
  enterCredentials: 'Ingresa tus credenciales para continuar',
  startManaging: 'Comienza a gestionar tus videos',
  name: 'Nombre',
  yourName: 'Tu nombre',
  email: 'Correo electrónico',
  emailPlaceholder: 'tu@ejemplo.com',
  password: 'Contraseña',
  yourPassword: 'Tu contraseña',
  minChars: 'Mín. 8 caracteres',
  noAccount: '¿No tienes una cuenta?',
  haveAccount: '¿Ya tienes una cuenta?',
  orgName: 'Nombre de la organización',
  orgNamePlaceholder: 'Acme S.L.',
  signupCloudSubtitle: 'Crea tu cuenta y elige un plan. Te redirigiremos a nuestro proveedor de pagos para finalizar.',
  continueToPayment: 'Continuar al pago',
  redirectingToPayment: 'Redirigiendo al pago...',
  forgotPassword: '¿Olvidaste tu contraseña?',
};

export default auth;
