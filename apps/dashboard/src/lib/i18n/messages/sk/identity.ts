import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Skôr než budete pokračovať',
  emailHint: 'Váš e-mail sa používa iba pre váš avatar a nikdy sa nezdieľa.',
  continue: 'Pokračovať',
};

export default identity;
