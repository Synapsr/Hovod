import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Bevor Sie fortfahren',
  emailHint: 'Ihre E-Mail wird nur für Ihren Avatar verwendet und nie weitergegeben.',
  continue: 'Weiter',
};

export default identity;
