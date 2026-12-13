import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { token, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState(null);
  const [notifications, setNotifications] = useState([]);

  const mergeNotification = (notif, showToast = true) => {
    if (!notif) return;
    const item = {
      id: notif._id || notif.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: notif.title || 'Update',
      message: notif.message || '',
      isRead: Boolean(notif.isRead),
      createdAt: notif.createdAt || new Date().toISOString(),
    };

    setNotifications((prev) => {
      if (prev.some((existing) => existing.id === item.id)) {
        return prev;
      }
      return [item, ...prev].slice(0, 30);
    });

    if (showToast) {
      toast(item.message || item.title, { icon: '🔔' });
    }
  };

  // Load persisted notifications whenever the user logs in or refreshes
  useEffect(() => {
    if (!isAuthenticated || !token) {
      setNotifications([]);
      return;
    }

    const fetchPersistedNotifications = async () => {
      try {
        const { data } = await api.get('/notifications');
        const mapped = (data.notifications || []).map((n) => ({
          id: n._id,
          title: n.title,
          message: n.message,
          isRead: Boolean(n.isRead),
          createdAt: n.createdAt,
        }));
        setNotifications(mapped);
      } catch {
        // Ignore transient failure if server is temporarily unreachable
      }
    };

    fetchPersistedNotifications();
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || '/';
    const client = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 3,
    });

    client.on('notification:new', (payload) => {
      mergeNotification(payload, true);
    });

    // Backward-compatible fallback if notification:new wasn't received first
    client.on('new_booking', (payload) => {
      if (payload?.notification) {
        mergeNotification(payload.notification, true);
      }
    });

    client.on('status_update', (payload) => {
      if (payload?.notification) {
        mergeNotification(payload.notification, true);
      }
    });

    setSocket(client);

    return () => {
      client.disconnect();
    };
  }, [isAuthenticated, token]);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await api.put('/notifications/read-all');
    } catch {
      // Keep optimistic state even if request fails
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <SocketContext.Provider
      value={{
        socket,
        notifications,
        unreadCount,
        markAllRead,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};
