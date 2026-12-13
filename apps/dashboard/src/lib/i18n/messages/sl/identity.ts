import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Preden nadaljujete',
  emailHint: 'Vaš e-poštni naslov se uporablja le za vaš avatar in se nikoli ne deli.',
  continue: 'Nadaljuj',
};

export default identity;
