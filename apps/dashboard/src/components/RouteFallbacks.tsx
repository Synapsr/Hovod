import { useEffect, type ReactNode } from 'react';
import { Link, isRouteErrorResponse, useLocation, useMatches, useNavigate, useRouteError } from 'react-router-dom';
import { isLoggedIn } from '../lib/auth.js';
import { useT } from '../lib/i18n/index.js';
import { AuthLogo } from './AuthShell.js';
import { Button, EmptyState, IconCircleAlert, IconSearch, buttonClasses } from './ui/index.js';

/** `handle` of the catch-all route, so a guard can tell an unknown address apart. */
export const NOT_FOUND_HANDLE = { notFound: true } as const;

/** True when the matched page is the catch-all "page not found" route. */
export function useIsNotFoundRoute(): boolean {
  return useMatches().some((m) => (m.handle as { notFound?: boolean } | undefined)?.notFound === true);
}

/** An error React Router raises itself for an address no route matches. */
export function isNotFoundError(error: unknown): boolean {
  return isRouteErrorResponse(error) && error.status === 404;
}

/** Back within the app, when this page was reached from another one of its pages. */
function BackButton({ variant }: { variant: 'primary' | 'secondary' | 'ghost' }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { key } = useLocation();
  if (key === 'default') return null;
  return <Button variant={variant} onClick={() => navigate(-1)}>{t.routeError.goBack}</Button>;
}

/** The way out: the videos once signed in, the sign-in page otherwise. */
function HomeLink({ variant }: { variant: 'primary' | 'secondary' | 'ghost' }) {
  const { t } = useT();
  const signedIn = isLoggedIn();
  return (
    <Link to={signedIn ? '/videos' : '/login'} className={buttonClasses({ variant })}>
      {signedIn ? t.routeError.goToVideos : t.routeError.signIn}
    </Link>
  );
}

/** Full-page frame for a fallback shown outside the dashboard (signed out, or a layout failed). */
function Standalone({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <AuthLogo />
        {children}
      </div>
    </main>
  );
}

/**
 * "Page not found" for an address no route matches: inside the dashboard for a
 * signed-in user, on its own page otherwise.
 */
export function NotFoundPage({ standalone = false }: { standalone?: boolean }) {
  const { t } = useT();
  const body = (
    <EmptyState
      icon={<IconSearch size={28} />}
      title={t.routeError.notFoundTitle}
      description={t.routeError.notFoundBody}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <HomeLink variant="primary" />
          <BackButton variant="ghost" />
        </div>
      }
    />
  );
  if (standalone) return <Standalone>{body}</Standalone>;
  return <div className="mx-auto w-full max-w-xl py-16">{body}</div>;
}

/**
 * `errorElement` of the route tree. It renders inside the router, so Back,
 * Forward and links keep working and leaving the page clears the error; it
 * never reloads by itself. An unknown address is not an error: it gets the
 * "page not found" page.
 */
export function RouteErrorPage({ inLayout = false }: { inLayout?: boolean }) {
  const { t } = useT();
  const error = useRouteError();
  const notFound = isNotFoundError(error);

  useEffect(() => {
    if (!notFound) console.error('[hovod] Page failed to render:', error);
  }, [error, notFound]);

  if (notFound) return <NotFoundPage standalone={!inLayout} />;

  const body = (
    <EmptyState
      icon={<IconCircleAlert size={28} className="text-danger" />}
      title={t.routeError.errorTitle}
      description={t.routeError.errorBody}
      action={
        <div className="flex flex-wrap items-center justify-center gap-2">
          <BackButton variant="primary" />
          <Button variant="secondary" onClick={() => window.location.reload()}>{t.routeError.tryAgain}</Button>
          <HomeLink variant="ghost" />
        </div>
      }
    />
  );
  if (!inLayout) return <Standalone>{body}</Standalone>;
  return <div role="alert" className="mx-auto w-full max-w-xl py-16">{body}</div>;
}
