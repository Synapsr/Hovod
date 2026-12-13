import { api } from '../../lib/api.js';
import { assistantClient } from './client.js';

export const assistants = assistantClient(api);
