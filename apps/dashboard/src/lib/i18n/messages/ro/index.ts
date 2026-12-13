import nav from './nav.js';
import common from './common.js';
import language from './language.js';
import type { LocaleMessages } from '../../types.js';

/** Partial: every key missing here is shown in English. */
const messages: LocaleMessages = {
  nav,
  common,
  language,
};

export default messages;
