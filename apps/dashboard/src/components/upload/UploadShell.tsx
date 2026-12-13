import { Outlet } from 'react-router-dom';
import { UploadProvider } from './UploadManager.js';
import { UploadTray } from './UploadTray.js';

/** Route wrapper around the dashboard: one upload queue and its tray for every page. */
export function UploadShell() {
  return (
    <UploadProvider>
      <Outlet />
      <UploadTray />
    </UploadProvider>
  );
}
