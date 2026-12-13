import { analyticsTools } from './analytics.js';
import { captionTools } from './captions.js';
import { commentTools } from './comments.js';
import { organizationTools } from './organization.js';
import { searchTools } from './search.js';
import type { AnyToolDef } from './types.js';
import { videoTools } from './videos.js';

/** Every tool, in the order `tools/list` presents them. */
export const ALL_TOOLS: AnyToolDef[] = [
  ...videoTools,
  ...captionTools,
  ...commentTools,
  ...analyticsTools,
  ...organizationTools,
  ...searchTools,
];
