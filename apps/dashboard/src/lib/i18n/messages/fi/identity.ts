import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Ennen kuin jatkat',
  emailHint: 'Sähköpostiosoitettasi käytetään vain profiilikuvaasi, eikä sitä koskaan jaeta.',
  continue: 'Jatka',
};

export default identity;
