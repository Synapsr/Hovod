import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Repor a palavra-passe',
  forgotBody: 'Introduza o seu endereço de email e enviaremos uma ligação de reposição.',
  sendLink: 'Enviar ligação de reposição',
  sending: 'A enviar...',
  sentTitle: 'Verifique a sua caixa de correio',
  sentBody: 'Se existir uma conta para {email}, uma ligação de reposição está a caminho.',
  noEmailTitle: 'O email não está configurado neste servidor',
  noEmailHint: 'O comando mostra uma ligação de utilização única válida durante uma hora. Executa o Hovod a partir do código-fonte? Use node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Escolha uma nova palavra-passe',
  newPassword: 'Nova palavra-passe',
  confirmPassword: 'Confirmar palavra-passe',
  mismatch: 'As duas palavras-passe não coincidem.',
  updateCta: 'Atualizar palavra-passe',
  updating: 'A atualizar...',
  doneTitle: 'Palavra-passe atualizada',
  doneBody: 'Já pode iniciar sessão com a nova palavra-passe.',
  invalidToken: 'Esta ligação de reposição é inválida ou expirou.',
  backToSignIn: 'Voltar ao início de sessão',
  noEmailBody: 'Este servidor não consegue enviar emails, por isso a ligação de reposição tem de vir do respetivo administrador, que a pode criar com este comando:',
  noEmailYourEmail: 'O seu email (preenche o comando)',
  noEmailCommand: 'Comando para o administrador do servidor',
  sentHelp: 'Nada passados alguns minutos? Verifique a pasta de spam ou experimente outro endereço.',
  tryAnotherEmail: 'Usar outro email',
  resetBody: 'Escolha uma nova palavra-passe para a sua conta Hovod.',
  requestNewLink: 'Pedir uma nova ligação',
};

export default password;
