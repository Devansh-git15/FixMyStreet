// src/context/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { session, authApi } from '../services/api';

interface User {
  id: number;
  fullName: string;
  email: string;
  phone?: string;
  city?: string;
  role: 'citizen' | 'broker' | 'admin';
  createdAt?: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  signIn: (user: User) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Try to restore session from local storage + verify with server
    (async () => {
      try {
        const cachedUser = await session.get();
        if (cachedUser) {
          setUser(cachedUser);
          // Verify session is still valid with server
          const { ok, data } = await authApi.me();
          if (ok) {
            setUser(data);
            await session.save(data);
          } else {
            await session.clear();
            setUser(null);
          }
        }
      } catch (_) {
        // Network error — keep cached user if available
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const signIn = async (userData: User) => {
    setUser(userData);
    await session.save(userData);
  };

  const signOut = async () => {
    try { await authApi.logout(); } catch (_) {}
    await session.clear();
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const { ok, data } = await authApi.me();
      if (ok) {
        setUser(data);
        await session.save(data);
      }
    } catch (_) {}
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, signIn, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
