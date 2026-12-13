import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Prima di continuare',
  emailHint: "La tua email serve solo per l'avatar e non viene mai condivisa.",
  continue: 'Continua',
};

export default identity;
