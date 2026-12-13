import { appendFileSync } from 'node:fs';

/** Report optional integration coverage in both local output and the CI job summary. */
export function reportSkipped(suite, reason) {
  const message = `SKIPPED ${suite} — ${reason}`;
  console.warn(message);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${message}\n`);
  }
}
