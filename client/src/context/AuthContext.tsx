import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User } from '../types';
import { api } from '../services/api';
import { syncExistingPushSubscription } from '../services/notificationService';

const TOKEN_STORAGE_KEY = 'ubicadog_token';
const USER_CACHE_STORAGE_KEY = 'ubicadog_user_cache';

function loadCachedUser(): User | null {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const rawUser = localStorage.getItem(USER_CACHE_STORAGE_KEY);
    if (!token || !rawUser) return null;
    return JSON.parse(rawUser) as User;
  } catch {
    return null;
  }
}

function saveCachedUser(u: User | null): void {
  try {
    if (u) {
      localStorage.setItem(USER_CACHE_STORAGE_KEY, JSON.stringify(u));
    } else {
      localStorage.removeItem(USER_CACHE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, recaptchaToken?: string) => Promise<User>;
  employeeLogin: (email: string, password: string) => Promise<void>;
  googleLogin: (idToken: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    phone?: string,
    recaptchaToken?: string
  ) => Promise<void>;
  updateProfile: (profileData: {
    name?: string;
    email?: string;
    phone?: string;
    avatarUrl?: string;
    homeAddress?: string;
    homeLatitude?: number;
    homeLongitude?: number;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<User>;
  deleteAccount: (payload: { currentPassword?: string; confirmText?: string }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => loadCachedUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  const persistSession = (token: string | undefined, nextUser: User) => {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
    saveCachedUser(nextUser);
    setUser(nextUser);
  };

  const clearSession = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    saveCachedUser(null);
    setUser(null);
  };

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      saveCachedUser(null);
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await api.get('/auth/me');
      if (res.data?.user) {
        saveCachedUser(res.data.user);
        setUser(res.data.user);
        void syncExistingPushSubscription({
          lat: res.data.user?.homeLatitude,
          lng: res.data.user?.homeLongitude,
        });
      }
    } catch (err: any) {
      // Only invalidate session when the backend explicitly rejects the JWT (401).
      // Transient network blips or Render cold-start 502/503s must never wipe the user's session.
      if (err?.response?.status === 401) {
        clearSession();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (
    email: string,
    password: string,
    recaptchaToken?: string
  ): Promise<User> => {
    const res = await api.post('/auth/login', { email, password, recaptchaToken });
    persistSession(res.data.token, res.data.user);
    void syncExistingPushSubscription({
      lat: res.data.user?.homeLatitude,
      lng: res.data.user?.homeLongitude,
    });
    return res.data.user;
  };

  const employeeLogin = async (email: string, password: string) => {
    const res = await api.post('/auth/employee-login', { email, password });
    persistSession(res.data.token, res.data.user);
  };

  const googleLogin = async (idToken: string) => {
    const res = await api.post('/auth/google', { idToken });
    persistSession(res.data.token, res.data.user);
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    phone?: string,
    recaptchaToken?: string
  ) => {
    const res = await api.post('/auth/register', { name, email, password, phone, recaptchaToken });
    persistSession(res.data.token, res.data.user);
  };

  const updateProfile = async (profileData: {
    name?: string;
    email?: string;
    phone?: string;
    avatarUrl?: string;
    homeAddress?: string;
    homeLatitude?: number;
    homeLongitude?: number;
    currentPassword?: string;
    newPassword?: string;
  }): Promise<User> => {
    const res = await api.put('/auth/profile', profileData);
    persistSession(res.data.token, res.data.user);
    void syncExistingPushSubscription({
      lat: res.data.user?.homeLatitude,
      lng: res.data.user?.homeLongitude,
    });
    return res.data.user;
  };

  const deleteAccount = async (payload: {
    currentPassword?: string;
    confirmText?: string;
  }): Promise<void> => {
    await api.delete('/auth/account', { data: payload });
    clearSession();
  };

  const logout = () => {
    clearSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        employeeLogin,
        googleLogin,
        register,
        updateProfile,
        deleteAccount,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
