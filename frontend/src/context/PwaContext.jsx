import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from './AuthContext';

const PwaContext = createContext(null);

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PwaProvider({ children }) {
  const { isAuthenticated, user, updateUser } = useAuth();

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true
    );
  });
  const [pushSupported] = useState(() =>
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
  const [pushPermission, setPushPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [isPushSubscribed, setIsPushSubscribed] = useState(
    Boolean(user?.hasPushSubscription)
  );
  const [pushBusy, setPushBusy] = useState(false);

  // Sync subscription state when user refreshes
  useEffect(() => {
    setIsPushSubscribed(Boolean(user?.hasPushSubscription));
  }, [user?.hasPushSubscription]);

  // Register Service Worker (/sw.js)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  // Online / Offline listeners
  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      toast.success('Back online! Real-time sync resumed.');
    };
    const goOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // PWA Install Prompt capture
  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      toast.success('SkillBridge installed as an app!');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice?.outcome === 'accepted') {
        setIsInstalled(true);
      }
      return;
    }

    if (isInstalled) {
      toast.success('SkillBridge is already installed on this device.');
      return;
    }

    toast('To install SkillBridge: open your browser menu and select "Install App" or "Add to Home Screen".', {
      duration: 5000,
    });
  }, [deferredPrompt, isInstalled]);

  const enablePushNotifications = useCallback(
    async ({ silent = false } = {}) => {
      if (!isAuthenticated) {
        if (!silent) toast.error('Please log in first to enable Push Alerts.');
        return false;
      }
      if (!pushSupported) {
        if (!silent) toast.error('Push notifications are not supported on this browser.');
        return false;
      }

      setPushBusy(true);
      try {
        const keyRes = await api.get('/notifications/vapid-public-key');
        const publicKey = keyRes.data?.publicKey;
        if (!keyRes.data?.configured || !publicKey) {
          if (!silent) {
            toast.error('Web Push VAPID keys are not configured on the server yet.');
          }
          return false;
        }

        let permission = Notification.permission;
        if (permission === 'default') {
          permission = await Notification.requestPermission();
        }
        setPushPermission(permission);

        if (permission !== 'granted') {
          if (!silent) {
            toast.error('Notification permission denied in browser settings.');
          }
          return false;
        }

        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
        }

        await api.post('/notifications/subscribe', { subscription });
        setIsPushSubscribed(true);
        if (user) {
          updateUser({ ...user, hasPushSubscription: true });
        }
        if (!silent) {
          toast.success('Push Notifications enabled — you will receive alerts even when the tab is closed!');
        }
        return true;
      } catch (err) {
        if (!silent) {
          toast.error(err?.response?.data?.message || 'Could not enable Push Notifications.');
        }
        return false;
      } finally {
        setPushBusy(false);
      }
    },
    [isAuthenticated, pushSupported, updateUser, user]
  );

  const disablePushNotifications = useCallback(async () => {
    setPushBusy(true);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe().catch(() => {});
        }
      }
      await api.delete('/notifications/subscribe');
      setIsPushSubscribed(false);
      if (user) {
        updateUser({ ...user, hasPushSubscription: false });
      }
      toast('Push Notifications paused.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to pause Push Notifications.');
    } finally {
      setPushBusy(false);
    }
  }, [updateUser, user]);

  // Ask for Notification Permission once on login when browser permission is default or granted
  useEffect(() => {
    if (!isAuthenticated || !pushSupported || !user?.id) return;
    const sessionKey = `sb_push_asked_${user.id}`;
    if (Notification.permission === 'granted' && !isPushSubscribed) {
      enablePushNotifications({ silent: true });
      return;
    }
    if (Notification.permission === 'default' && !sessionStorage.getItem(sessionKey)) {
      sessionStorage.setItem(sessionKey, '1');
      enablePushNotifications({ silent: true });
    }
  }, [isAuthenticated, pushSupported, user?.id, isPushSubscribed, enablePushNotifications]);

  return (
    <PwaContext.Provider
      value={{
        isOnline,
        canInstall: Boolean(deferredPrompt),
        isInstalled,
        triggerInstall,
        pushSupported,
        pushPermission,
        isPushSubscribed,
        pushBusy,
        enablePushNotifications,
        disablePushNotifications,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa() {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwa must be used inside PwaProvider');
  }
  return ctx;
}
