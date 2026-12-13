import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Repor a palavra-passe',
  forgotBody: 'Introduza o seu endereço de email e enviaremos uma ligação de reposição.',
  sendLink: 'Enviar ligação de reposição',
  sending: 'A enviar...',
  sentTitle: 'Verifique a sua caixa de correio',
  sentBody: 'Se existir uma conta para {email}, uma ligação de reposição está a caminho.',
  noEmailTitle: 'O email não está configurado neste servidor',
  noEmailHint: 'Um administrador pode gerar uma ligação de reposição de utilização única no servidor com: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
