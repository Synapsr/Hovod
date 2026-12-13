import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Fuair tú cuireadh',
  joinOrg: 'Glac páirt in {org} ar Hovod',
  invitedAs: 'Cuireadh do {email}',
  accept: 'Glac leis an gcuireadh',
  accepting: 'Á chur leis...',
  createAccountHint: 'Roghnaigh ainm agus pasfhocal chun do chuntas a chruthú.',
  signInHint: 'Tá cuntas Hovod agat cheana. Cuirfear an eagraíocht leis má ghlacann tú leis an gcuireadh.',
  invalid: 'Tá an cuireadh neamhbhailí nó imithe in éag.',
  loading: 'Cuireadh á lódáil...',
  failedAccept: 'Níorbh fhéidir glacadh leis an gcuireadh',
  passwordHint: 'Tá cuntas Hovod ag {email} cheana. Cuir isteach pasfhocal an chuntais sin chun páirt a ghlacadh.',
  passwordOf: 'Pasfhocal do {email}',
  wrongPassword: 'Pasfhocal mícheart don chuntas seo.',
  otherAccount: 'Tá tú sínithe isteach mar {current}. Má ghlacann tú leis, sínífear an brabhsálaí seo isteach mar {invited}.',
  loadFailed: 'Níorbh fhéidir an cuireadh a lódáil. Seiceáil do cheangal agus bain triail eile as.',
};

export default invite;
