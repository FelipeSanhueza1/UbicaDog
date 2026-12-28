import axios from 'axios';

const ENV_API_URL =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL.trim().replace(/\/+$/, '')
    : '';

const ENV_WEB_URL =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_WEB_URL
    ? process.env.EXPO_PUBLIC_WEB_URL.trim().replace(/\/+$/, '')
    : '';

export const WEB_BASE_URL = ENV_WEB_URL || 'https://ubicadog.cl';
export const API_BASE_URL = ENV_API_URL || `${WEB_BASE_URL}/api`;
export const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, '');

export interface MobileUser {
  id: string;
  email: string;
  name: string;
  role?: string;
  phone?: string;
  subscriptionTier?: string;
}

let authToken: string | null = null;
let storedUser: MobileUser | null = null;

export function getAuthToken(): string | null {
  return authToken;
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getStoredUser(): MobileUser | null {
  return storedUser;
}

export function setStoredSession(token: string, user: MobileUser): void {
  authToken = token;
  storedUser = user;
}

export function clearStoredSession(): void {
  authToken = null;
  storedUser = null;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});

api.interceptors.request.use((config) => {
  if (authToken) {
    config.headers = config.headers || ({} as any);
    (config.headers as any).Authorization = `Bearer ${authToken}`;
  }
  return config;
});
