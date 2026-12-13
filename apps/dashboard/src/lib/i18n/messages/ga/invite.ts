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
};

export default invite;
