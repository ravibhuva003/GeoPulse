import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_BASE_URL } from '../utils/api';
import { useAuth } from './AuthContext';

const AdminSocketContext = createContext(null);

export function AdminSocketProvider({ children }) {
  const { token, admin } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token || !admin) {
      setConnected(false);
      setSocket(null);
      return;
    }

    const s = io(SOCKET_BASE_URL, {
      auth: { role: 'admin', token },
      transports: ['websocket', 'polling'],
    });

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', () => setConnected(false));

    setSocket(s);

    return () => {
      s.disconnect();
      setConnected(false);
      setSocket(null);
    };
  }, [token, admin]);

  return (
    <AdminSocketContext.Provider value={{ socket, connected }}>
      {children}
    </AdminSocketContext.Provider>
  );
}

export function useAdminSocket() {
  return useContext(AdminSocketContext) || { socket: null, connected: false };
}
