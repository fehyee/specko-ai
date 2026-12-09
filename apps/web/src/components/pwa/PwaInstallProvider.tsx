'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  type BeforeInstallPromptEvent,
  clearInstallDismiss,
  dismissInstallPrompt,
  isIosDevice,
  isStandaloneDisplay,
  readInstallDismissed,
} from '@/lib/pwa-install';

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable' | 'manual';

export type PwaInstallContextValue = {
  ready: boolean;
  installed: boolean;
  ios: boolean;
  dismissed: boolean;
  canNativePrompt: boolean;
  /** True when we should offer install UX (native prompt or manual instructions). */
  installable: boolean;
  promptInstall: () => Promise<PwaInstallOutcome>;
  dismissChip: () => void;
};

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setInstalled(isStandaloneDisplay());
    setIos(isIosDevice());
    setDismissed(readInstallDismissed());
    setReady(true);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      clearInstallDismiss();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayMode = () => setInstalled(isStandaloneDisplay());
    mq.addEventListener?.('change', onDisplayMode);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      mq.removeEventListener?.('change', onDisplayMode);
    };
  }, []);

  const canNativePrompt = Boolean(deferred) && !installed;

  const promptInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    if (installed) return 'accepted';
    if (!deferred) return ios ? 'manual' : 'unavailable';

    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      setDeferred(null);
      if (choice.outcome === 'accepted') {
        setInstalled(true);
        clearInstallDismiss();
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      setDeferred(null);
      return 'unavailable';
    }
  }, [deferred, installed, ios]);

  const dismissChip = useCallback(() => {
    dismissInstallPrompt();
    setDismissed(true);
  }, []);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      ready,
      installed,
      ios,
      dismissed,
      canNativePrompt,
      installable: ready && !installed,
      promptInstall,
      dismissChip,
    }),
    [ready, installed, ios, dismissed, canNativePrompt, promptInstall, dismissChip],
  );

  return <PwaInstallContext.Provider value={value}>{children}</PwaInstallContext.Provider>;
}

export function usePwaInstall() {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstall must be used within PwaInstallProvider');
  }
  return ctx;
}
