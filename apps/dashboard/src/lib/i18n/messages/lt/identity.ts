import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Prieš tęsiant',
  emailHint: 'El. paštą naudojame tik pseudoportretui ir niekada juo nesidalijame.',
  continue: 'Tęsti',
};

export default identity;
