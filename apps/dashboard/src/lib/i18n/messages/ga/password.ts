import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Athshocraigh do phasfhocal',
  forgotBody: 'Cuir isteach do sheoladh ríomhphoist agus seolfaimid nasc athshocraithe chugat.',
  sendLink: 'Seol nasc athshocraithe',
  sending: 'Á sheoladh...',
  sentTitle: 'Seiceáil do bhosca isteach',
  sentBody: 'Má tá cuntas ag {email}, tá nasc athshocraithe ar an mbealach.',
  noEmailTitle: 'Níl ríomhphost cumraithe ar an bhfreastalaí seo',
  noEmailHint: 'Is féidir le riarthóir nasc athshocraithe aonuaire a thaispeáint ar an bhfreastalaí leis an ordú: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Roghnaigh pasfhocal nua',
  newPassword: 'Pasfhocal nua',
  confirmPassword: 'Deimhnigh an pasfhocal',
  mismatch: 'Ní hionann na pasfhocail.',
  updateCta: 'Athraigh an pasfhocal',
  updating: 'Á nuashonrú...',
  doneTitle: 'Athraíodh an pasfhocal',
  doneBody: 'Is féidir leat síniú isteach le do phasfhocal nua anois.',
  invalidToken: 'Tá an nasc athshocraithe neamhbhailí nó imithe in éag.',
  backToSignIn: 'Ar ais chuig síniú isteach',
};

export default password;
