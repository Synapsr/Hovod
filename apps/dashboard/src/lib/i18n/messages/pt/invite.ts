import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Recebeu um convite',
  joinOrg: 'Junte-se a {org} no Hovod',
  invitedAs: 'Convidado como {email}',
  accept: 'Aceitar convite',
  accepting: 'A aderir...',
  createAccountHint: 'Escolha um nome e uma palavra-passe para criar a sua conta.',
  signInHint: 'Já tem uma conta Hovod: ao aceitar, esta organização é adicionada à conta.',
  invalid: 'Este convite é inválido ou expirou.',
  loading: 'A carregar o convite...',
  failedAccept: 'Não foi possível aceitar o convite',
  passwordHint: '{email} já tem uma conta Hovod. Introduza a palavra-passe dessa conta para aderir.',
  passwordOf: 'Palavra-passe de {email}',
  wrongPassword: 'Palavra-passe incorreta para esta conta.',
  otherAccount: 'Tem sessão iniciada como {current}. Ao aceitar, este navegador passa a ter sessão iniciada como {invited}.',
  loadFailed: 'Não foi possível carregar o convite. Verifique a sua ligação e tente novamente.',
};

export default invite;
