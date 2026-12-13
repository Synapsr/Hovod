import { Suspense, lazy, type ReactNode } from 'react';
import {
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
  useLocation,
} from 'react-router-dom';
import { isLoggedIn } from './lib/auth.js';
import { SettingsProvider } from './lib/settings-context.js';
import { I18nProvider } from './lib/i18n/index.js';
import { DashboardLayout } from './components/layout/DashboardLayout.js';
import { SubscriptionGate } from './components/SubscriptionGate.js';
import { LoginPage } from './components/LoginPage.js';
import { SignupPage } from './components/SignupPage.js';
import { VideosPage } from './pages/VideosPage.js';
import { NewVideoPage } from './pages/NewVideoPage.js';
import { VideoDetailPage } from './pages/VideoDetailPage.js';
import { AnalyticsPage } from './pages/AnalyticsPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { AssistantsPage } from './pages/AssistantsPage.js';
import { OAuthConsentPage } from './pages/OAuthConsentPage.js';
import { ApiKeysPage } from './pages/ApiKeysPage.js';
import { MembersPage } from './pages/MembersPage.js';
import { BillingSuccessPage } from './pages/BillingSuccessPage.js';
import { BillingCancelPage } from './pages/BillingCancelPage.js';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.js';
import { ResetPasswordPage } from './pages/ResetPasswordPage.js';
import { InvitePage } from './pages/InvitePage.js';
import { ToastProvider } from './components/ui/index.js';
import { NOT_FOUND_HANDLE, NotFoundPage, RouteErrorPage, useIsNotFoundRoute } from './components/RouteFallbacks.js';
import { UploadShell } from './components/upload/UploadShell.js';

// Public player pages are code-split so the dashboard bundle does not carry hls.js
// (the /embed route is normally served by the standalone embed entry, this is the SPA fallback)
const EmbedPlayer = lazy(() => import('./components/EmbedPlayer.js').then((m) => ({ default: m.EmbedPlayer })));
const WatchPage = lazy(() => import('./components/WatchPage.js').then((m) => ({ default: m.WatchPage })));

// Component showcase for visual review. `import.meta.env.DEV` is false in builds,
// so the route and its chunk are dropped from production bundles.
const UiShowcase = import.meta.env.DEV
  ? lazy(() => import('./pages/dev/UiShowcasePage.js').then((m) => ({ default: m.UiShowcasePage })))
  : null;

/** Public pages (/embed, /watch) must not fetch the authenticated org settings — the playback response carries them. */
/**
 * Routes usable without a session. The platform settings request is skipped on
 * these (it needs a token and would answer 401 in the console — including on the
 * signup page, the first page a cloud customer ever sees).
 */
const PUBLIC_ROUTE_RE = import.meta.env.DEV
  ? /^\/(embed|watch)\/|^\/(login|signup|forgot-password|reset-password|invite|billing|dev)(\/|$)/
  : /^\/(embed|watch)\/|^\/(login|signup|forgot-password|reset-password|invite|billing)(\/|$)/;

function AuthGuard() {
  const notFound = useIsNotFoundRoute();
  const { pathname, search } = useLocation();
  if (!isLoggedIn()) {
    // An assistant's sign-in request comes back here once the user has signed in.
    if (pathname === '/oauth/consent') {
      return <Navigate replace to={`/login?from=${encodeURIComponent(pathname + search)}`} />;
    }
    // An unknown address is not a page to sign in for.
    return notFound ? <NotFoundPage standalone /> : <LoginPage />;
  }
  return <Outlet />;
}

function RouteAwareSettings({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // Signed out, an unknown address shows "page not found": no session to read settings with.
  const signedOutNotFound = useIsNotFoundRoute() && !isLoggedIn();
  return <SettingsProvider enabled={!PUBLIC_ROUTE_RE.test(pathname) && !signedOutNotFound}>{children}</SettingsProvider>;
}

function PublicFallback() {
  return <div className="min-h-screen bg-background" />;
}

/** Providers that need the router (the current path), around every page. */
function RootLayout() {
  return (
    <RouteAwareSettings>
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </RouteAwareSettings>
  );
}

/**
 * Every page of the app. An address no route matches gets "page not found"
 * (the catch-all), never an error. A page that fails to render gets the
 * router's error page, inside the dashboard when it can, so Back and the links
 * keep working.
 */
export const appRoutes = createRoutesFromElements(
  <Route element={<RootLayout />} errorElement={<RouteErrorPage />}>
    {/* Public routes — no sidebar */}
    <Route path="/embed/:playbackId" element={<Suspense fallback={<PublicFallback />}><EmbedPlayer /></Suspense>} />
    <Route path="/watch/:playbackId" element={<Suspense fallback={<PublicFallback />}><WatchPage /></Suspense>} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/signup" element={<SignupPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
    <Route path="/invite/:token" element={<InvitePage />} />
    {/* Stripe's cancel_url — reachable without a session so a closed tab still lands somewhere sane */}
    <Route path="/billing/cancel" element={<BillingCancelPage />} />
    {UiShowcase && <Route path="/dev/ui" element={<Suspense fallback={<PublicFallback />}><UiShowcase /></Suspense>} />}

    {/* Signed in, but outside the gate: this page is what makes the org active */}
    <Route element={<AuthGuard />}>
      <Route path="/billing/success" element={<BillingSuccessPage />} />
      <Route path="/oauth/consent" element={<OAuthConsentPage />} />
    </Route>

    {/* Dashboard routes — with sidebar */}
    <Route element={<AuthGuard />}>
      <Route element={<SubscriptionGate />}>
        {/* One upload queue for every dashboard page, so moving around never stops an upload */}
        <Route element={<UploadShell />}>
          <Route element={<DashboardLayout />}>
            <Route errorElement={<RouteErrorPage inLayout />}>
              <Route index element={<Navigate to="/videos" replace />} />
              <Route path="/videos" element={<VideosPage />} />
              <Route path="/videos/new" element={<NewVideoPage />} />
              <Route path="/videos/:id" element={<VideoDetailPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/assistants" element={<AssistantsPage />} />
              <Route path="/api-keys" element={<ApiKeysPage />} />
              <Route path="/members" element={<MembersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" handle={NOT_FOUND_HANDLE} element={<NotFoundPage />} />
            </Route>
          </Route>
        </Route>
      </Route>
    </Route>
  </Route>,
);

/*
 * A data router (rather than <BrowserRouter>) so pages can hold a navigation
 * with `useBlocker`: links, Back/Forward and programmatic navigation alike.
 * Made on first render, so the route tree can be loaded without a browser.
 */
let browserRouter: ReturnType<typeof createBrowserRouter> | null = null;

export function App() {
  browserRouter ??= createBrowserRouter(appRoutes);
  return (
    <I18nProvider>
      <RouterProvider router={browserRouter} />
    </I18nProvider>
  );
}
