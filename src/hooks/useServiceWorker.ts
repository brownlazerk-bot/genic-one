import { useCallback, useEffect, useRef, useState } from 'react';

export interface ServiceWorkerState {
  supported: boolean;
  updateAvailable: boolean;
  applyUpdate: () => void;
  dismissUpdate: () => void;
}

export function useServiceWorker(): ServiceWorkerState {
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    window.isSecureContext;

  const [updateAvailable, setUpdateAvailable] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const refreshingRef = useRef(false);

  useEffect(() => {
    if (!supported) return;

    let registration: ServiceWorkerRegistration | undefined;
    let disposed = false;

    const onControllerChange = () => {
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      window.location.reload();
    };

    const monitorInstalling = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (
          worker.state === 'installed' &&
          navigator.serviceWorker.controller &&
          !disposed
        ) {
          waitingWorkerRef.current = worker;
          setUpdateAvailable(true);
        }
      });
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (disposed) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = reg.waiting;
          setUpdateAvailable(true);
        }
        reg.addEventListener('updatefound', () => {
          monitorInstalling(reg.installing);
        });
      })
      .catch(() => {
        // Registration can fail on restricted environments without breaking the app
      });

    // Periodic gentle update check every 30 minutes
    const intervalId = window.setInterval(() => {
      registration?.update().catch(() => {});
    }, 30 * 60 * 1000);

    return () => {
      disposed = true;
      window.clearInterval(intervalId);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, [supported]);

  const applyUpdate = useCallback(() => {
    const waiting = waitingWorkerRef.current;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return {
    supported,
    updateAvailable,
    applyUpdate,
    dismissUpdate,
  };
}
