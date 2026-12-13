import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { getCurrentOrgId } from '../../lib/auth.js';
import { useT } from '../../lib/i18n/index.js';
import type { Asset } from '../../lib/types.js';
import { IconButton, IconCheck, IconX, buttonClasses, cn } from '../ui/index.js';
import { readSharedFlag, SHARED_FLAG_EVENT } from './actions.js';
import { useHasApiKey, useOverview } from './queries.js';

const DISMISS_KEY_PREFIX = 'hovod_library_checklist_dismissed_';

function dismissKey() {
  return `${DISMISS_KEY_PREFIX}${getCurrentOrgId() ?? 'default'}`;
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(dismissKey()) === '1';
  } catch {
    return false;
  }
}

interface Step {
  id: string;
  done: boolean;
  title: string;
  description: string;
  action: ReactNode;
}

/**
 * First-run checklist, ticked from what the workspace actually has: a video,
 * a share (a copied link here, or any view from outside), an API key.
 * In the empty library it is part of the page; next to videos it is a card
 * that can be dismissed, and it disappears once everything is done.
 */
export function GettingStarted({ total, firstReady, variant }: { total: number; firstReady: Asset | null; variant: 'empty' | 'card' }) {
  const { t } = useT();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [sharedFlag, setSharedFlag] = useState(readSharedFlag);
  const overview = useOverview('all');
  const apiKey = useHasApiKey(true);

  useEffect(() => {
    const onShared = () => setSharedFlag(true);
    window.addEventListener(SHARED_FLAG_EVENT, onShared);
    return () => window.removeEventListener(SHARED_FLAG_EVENT, onShared);
  }, []);

  const shared = sharedFlag || (overview.data?.summary.views ?? 0) > 0;
  const steps: Step[] = [
    {
      id: 'upload',
      done: total > 0,
      title: t.library.stepUploadTitle,
      description: t.library.stepUploadText,
      action: <Link to="/videos/new" className={buttonClasses({ size: 'sm', variant: 'secondary' })}>{t.library.stepUploadAction}</Link>,
    },
    {
      id: 'share',
      done: shared,
      title: t.library.stepShareTitle,
      description: t.library.stepShareText,
      action: firstReady
        ? <Link to={`/videos/${firstReady.id}`} className={buttonClasses({ size: 'sm', variant: 'secondary' })}>{t.library.stepShareAction}</Link>
        : <span className="text-xs text-fg-subtle">{t.library.stepShareWaiting}</span>,
    },
  ];
  // Members who may not list API keys do not get a step they cannot complete.
  if (apiKey.data !== null) {
    steps.push({
      id: 'api-key',
      done: apiKey.data === true,
      title: t.library.stepApiTitle,
      description: t.library.stepApiText,
      action: <Link to="/api-keys" className={buttonClasses({ size: 'sm', variant: 'secondary' })}>{t.library.stepApiAction}</Link>,
    });
  }

  const doneCount = steps.filter((s) => s.done).length;
  const loading = overview.isLoading || apiKey.isLoading;
  if (variant === 'card' && (dismissed || loading || doneCount === steps.length)) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(dismissKey(), '1');
    } catch { /* hidden for this visit only */ }
  };

  return (
    <section aria-labelledby="getting-started" className={cn('rounded-lg border border-border bg-surface', variant === 'card' ? 'mb-6 px-5 py-4' : 'px-5 py-5 sm:px-6')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="getting-started" className="text-[15px] font-bold tracking-[-0.02em] text-fg">{t.library.gettingStarted}</h2>
          <p className="mt-0.5 text-[13px] text-fg-subtle">
            {t.library.stepsDone.replace('{done}', String(doneCount)).replace('{total}', String(steps.length))}
          </p>
        </div>
        {variant === 'card' && (
          <IconButton size="sm" label={t.library.dismissChecklist} icon={<IconX size={16} />} onClick={dismiss} />
        )}
      </div>
      <ol className={cn('mt-4 grid gap-3', steps.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
        {steps.map((step, index) => (
          <li key={step.id} className="flex gap-3 rounded-md border border-border bg-background px-3.5 py-3">
            <span
              className={cn(
                'mt-px grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-xs font-semibold',
                step.done ? 'border-transparent bg-success-solid text-background' : 'border-border-strong text-fg-muted',
              )}
            >
              {step.done ? <IconCheck size={14} /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className={cn('text-sm font-bold', step.done ? 'text-fg-muted line-through decoration-fg-faint' : 'text-fg')}>
                {step.title}
                <span className="sr-only"> ({step.done ? t.library.stepDone : t.library.stepTodo})</span>
              </h3>
              <p className="mt-0.5 text-[13px] text-fg-subtle">{step.description}</p>
              {!step.done && <div className="mt-2.5">{step.action}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
