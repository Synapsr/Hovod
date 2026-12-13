import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Voordat je verdergaat',
  emailHint: 'Je e-mailadres wordt alleen gebruikt voor je avatar en nooit gedeeld.',
  continue: 'Doorgaan',
};

export default identity;
