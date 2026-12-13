import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Athshocraigh do phasfhocal',
  forgotBody: 'Cuir isteach do sheoladh ríomhphoist agus seolfaimid nasc athshocraithe chugat.',
  sendLink: 'Seol nasc athshocraithe',
  sending: 'Á sheoladh...',
  sentTitle: 'Seiceáil do bhosca isteach',
  sentBody: 'Má tá cuntas ag {email}, tá nasc athshocraithe ar an mbealach.',
  noEmailTitle: 'Níl ríomhphost cumraithe ar an bhfreastalaí seo',
  noEmailHint: 'Taispeánann an t-ordú nasc aonuaire atá bailí ar feadh uair an chloig. An bhfuil Hovod á rith agat ón bhfoinse? Úsáid node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Ní féidir leis an bhfreastalaí seo ríomhphost a sheoladh, mar sin caithfidh an nasc athshocraithe teacht óna riarthóir. Is féidir leis an riarthóir é a chruthú leis an ordú seo:',
  noEmailYourEmail: 'Do ríomhphost (líontar san ordú é)',
  noEmailCommand: 'Ordú do riarthóir an fhreastalaí',
  sentHelp: 'Faic tar éis cúpla nóiméad? Seiceáil d’fhillteán turscair nó bain triail as seoladh eile.',
  tryAnotherEmail: 'Úsáid ríomhphost eile',
  resetBody: 'Roghnaigh pasfhocal nua do do chuntas Hovod.',
  requestNewLink: 'Iarr nasc nua',
};

export default password;
