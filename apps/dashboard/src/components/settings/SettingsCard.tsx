import type { ReactNode } from 'react';
import { Card, CardHeader, cn } from '../ui/index.js';

/** One block of a settings tab: a titled card with its controls. */
export function SettingsCard({
  title,
  description,
  meta,
  actions,
  children,
  className,
  ...rest
}: {
  title: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  'aria-busy'?: boolean;
}) {
  return (
    <Card className={cn('px-4 sm:px-6', className)} {...rest}>
      <CardHeader title={title} description={description} meta={meta} actions={actions} />
      {children && <div className="mt-5">{children}</div>}
    </Card>
  );
}
