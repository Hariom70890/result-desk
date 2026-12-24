import { useEffect, useState } from 'react';
import {
  Download,
  Monitor,
  MoreVertical,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import {
  triggerWindowsInstallerDownload,
  useOnlineStatus,
  usePWAInstall,
} from '../../hooks/usePWAInstall';

export const APP_LOGO_SRC = '/pwa-192x192.png';

interface InstallGuideModalProps {
  open: boolean;
  isWindows: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  windowsInstallerUrl: string;
  onClose: () => void;
}

function InstallGuideModal({
  open,
  isWindows,
  isIOS,
  isAndroid,
  windowsInstallerUrl,
  onClose,
}: InstallGuideModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install Result Sheet 2026-27 App"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={APP_LOGO_SRC}
              alt="Result Sheet 2026-27 logo"
              referrerPolicy="no-referrer"
              className="h-12 w-12 shrink-0 rounded-xl border border-emerald-900/15 object-cover shadow-xs"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                {isWindows ? 'Install Windows Desktop App' : 'Add Result Sheet App'}
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isWindows
                  ? 'Real .exe desktop installer — not a browser shortcut'
                  : 'Quick full-screen access from your home screen'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install guide"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3.5 text-xs text-slate-700">
          {isWindows ? (
            windowsInstallerUrl ? (
              <ol className="space-y-2.5">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Click <strong className="text-slate-900">Download .exe Installer</strong> below to save <span className="font-mono text-[11px]">ResultSheet-Setup-2026-27.exe</span>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Run the downloaded file to install <strong className="text-slate-900">Result Sheet 2026-27</strong> as a standalone Windows app with its own Start Menu &amp; Desktop icon.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5">
                <p className="font-semibold text-emerald-950">
                  Windows Installer (.exe) is ready to build
                </p>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                      1
                    </span>
                    <span>
                      Build <span className="font-mono text-[11px]">ResultSheet-Setup-2026-27.exe</span> using the included <span className="font-mono text-[11px]">desktop</span> project or GitHub Actions workflow.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                      2
                    </span>
                    <span>
                      Upload the <span className="font-mono text-[11px]">.exe</span> and set <span className="font-mono text-[11px]">VITE_WINDOWS_INSTALLER_URL</span> so this button downloads it automatically.
                    </span>
                  </li>
                </ol>
                <p className="pt-1 text-[11px] text-slate-600">
                  Once installed, it appears in Windows Settings → Apps like any regular desktop software (not a Chrome shortcut).
                </p>
              </div>
            )
          ) : isIOS ? (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  1
                </span>
                <span>
                  Tap the{' '}
                  <strong className="inline-flex items-center gap-1 text-slate-900">
                    <Share className="h-3.5 w-3.5 text-emerald-800" /> Share
                  </strong>{' '}
                  button in the Safari toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>, then confirm <strong className="text-slate-900">Add</strong>.
                </span>
              </li>
            </ol>
          ) : isAndroid ? (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  1
                </span>
                <span>
                  Open the browser menu{' '}
                  <strong className="inline-flex items-center gap-0.5 text-slate-900">
                    <MoreVertical className="h-3.5 w-3.5 text-emerald-800" /> (3 dots)
                  </strong>{' '}
                  at the top-right.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  2
                </span>
                <span>
                  Tap <strong className="text-slate-900">Install app</strong> or <strong className="text-slate-900">Add to Home screen</strong>.
                </span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  1
                </span>
                <span>
                  Open this page in Chrome or Edge directly.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-[10px] font-bold text-white">
                  2
                </span>
                <span>
                  Click the{' '}
                  <strong className="inline-flex items-center gap-1 text-slate-900">
                    <Monitor className="h-3.5 w-3.5 text-emerald-800" /> Install
                  </strong>{' '}
                  option in the address bar or browser menu.
                </span>
              </li>
            </ol>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {isWindows && windowsInstallerUrl && (
            <button
              type="button"
              onClick={() => {
                triggerWindowsInstallerDownload(windowsInstallerUrl);
                onClose();
              }}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900"
            >
              <Download className="h-3.5 w-3.5" />
              Download .exe Installer
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`inline-flex h-9 w-full items-center justify-center rounded-md px-4 text-xs font-semibold ${
              isWindows && windowsInstallerUrl
                ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                : 'bg-emerald-800 text-white hover:bg-emerald-900'
            }`}
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'subtle';
  className?: string;
}

export function PWAInstallButton({ variant = 'header', className = '' }: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isDesktopApp,
    isWindows,
    isIOS,
    isAndroid,
    windowsInstallerUrl,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isDesktopApp) {
    return null;
  }

  const handleClick = async () => {
    // On Windows desktop, prioritize the real .exe installer instead of Chrome's shortcut prompt
    if (isWindows) {
      if (windowsInstallerUrl) {
        triggerWindowsInstallerDownload(windowsInstallerUrl);
        return;
      }
      setShowGuide(true);
      return;
    }

    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'flex w-full items-center justify-center gap-2 rounded-md border border-emerald-700 bg-emerald-50 px-2.5 py-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors'
      : variant === 'subtle'
        ? 'inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors whitespace-nowrap'
        : 'inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 px-2.5 sm:px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0';

  const label = isWindows
    ? windowsInstallerUrl
      ? 'Install App (.exe)'
      : 'Install App'
    : isIOS
      ? 'Add App'
      : 'Install App';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={isWindows ? 'Download Windows Desktop App Installer' : 'Install App'}
        className={`${buttonClasses} ${className}`.trim()}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={variant === 'header' ? 'hidden md:inline' : ''}>{label}</span>
      </button>

      <InstallGuideModal
        open={showGuide}
        isWindows={isWindows}
        isIOS={isIOS}
        isAndroid={isAndroid}
        windowsInstallerUrl={windowsInstallerUrl}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
}

export function PWAStartupBanner() {
  const {
    isInstallable,
    isInstalled,
    isDesktopApp,
    isWindows,
    isIOS,
    isAndroid,
    windowsInstallerUrl,
    bannerDismissed,
    dismissBanner,
    install,
  } = usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // Present startup suggestion gently after first paint so it feels smooth and welcoming
  useEffect(() => {
    if (isInstalled || isDesktopApp || bannerDismissed) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 700);
    return () => window.clearTimeout(timer);
  }, [isInstalled, isDesktopApp, bannerDismissed]);

  if (isInstalled || isDesktopApp || bannerDismissed || !visible) {
    return (
      <InstallGuideModal
        open={showGuide}
        isWindows={isWindows}
        isIOS={isIOS}
        isAndroid={isAndroid}
        windowsInstallerUrl={windowsInstallerUrl}
        onClose={() => setShowGuide(false)}
      />
    );
  }

  const handleAddApp = async () => {
    // On Windows desktop, deliver the real .exe installer instead of Chrome's shortcut prompt
    if (isWindows) {
      if (windowsInstallerUrl) {
        triggerWindowsInstallerDownload(windowsInstallerUrl);
        dismissBanner();
        return;
      }
      setShowGuide(true);
      return;
    }

    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        dismissBanner();
        return;
      }
      if (outcome === 'dismissed') {
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      <div
        role="region"
        aria-label="Install Result Sheet App suggestion"
        className="no-print fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 z-40 mx-auto max-w-sm rounded-xl border border-emerald-800/20 bg-white p-3.5 shadow-xl shadow-slate-900/15"
      >
        <div className="flex items-start gap-3">
          <img
            src={APP_LOGO_SRC}
            alt="Result Sheet 2026-27 logo"
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-xl border border-emerald-900/15 object-cover shadow-xs"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 leading-tight">
                  {isWindows ? 'Install Windows Desktop App' : 'Add Result Sheet App'}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 leading-snug">
                  {isWindows
                    ? 'Install as a real Windows app (.exe) for instant access to marks, A3 results & report cards.'
                    : 'Install on your device for instant full-screen access to marks, A3 results & report cards.'}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Dismiss install suggestion"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleAddApp()}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-3 text-[11px] font-semibold text-white hover:bg-emerald-900 transition-colors"
              >
                {isIOS || isAndroid ? (
                  <Smartphone className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Download className="h-3.5 w-3.5 shrink-0" />
                )}
                {isWindows
                  ? windowsInstallerUrl
                    ? 'Download Installer'
                    : 'Install App'
                  : 'Add to Device'}
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                Not Now
              </button>
            </div>
          </div>
        </div>
      </div>

      <InstallGuideModal
        open={showGuide}
        isWindows={isWindows}
        isIOS={isIOS}
        isAndroid={isAndroid}
        windowsInstallerUrl={windowsInstallerUrl}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-3 left-3 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>You are offline — reconnect to save changes.</span>
    </div>
  );
}
