import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Iniciar sessão',
  signUp: 'Registar',
  createAccount: 'Criar conta',
  createYourAccount: 'Crie a sua conta',
  signingIn: 'A iniciar sessão...',
  creatingAccount: 'A criar conta...',
  enterCredentials: 'Introduza as suas credenciais para continuar',
  startManaging: 'Comece a gerir os seus vídeos',
  name: 'Nome',
  yourName: 'O seu nome',
  email: 'Email',
  emailPlaceholder: 'voce@exemplo.com',
  password: 'Palavra-passe',
  yourPassword: 'A sua palavra-passe',
  minChars: 'Mín. 8 caracteres',
  noAccount: 'Não tem conta?',
  haveAccount: 'Já tem conta?',
  orgName: 'Nome da organização',
  orgNamePlaceholder: 'Acme, Lda.',
  signupCloudSubtitle: 'Crie a sua conta e escolha um plano. Será redirecionado para o nosso fornecedor de pagamentos para concluir.',
  continueToPayment: 'Continuar para o pagamento',
  redirectingToPayment: 'A redirecionar para o pagamento...',
  forgotPassword: 'Esqueceu-se da palavra-passe?',
};

export default auth;
