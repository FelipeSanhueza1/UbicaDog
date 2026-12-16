import axios from 'axios';
import { Platform } from 'react-native';

// Local Wi-Fi fallback for Expo Go local development on physical phone
const LOCAL_WIFI_IP = '192.168.1.130';

const ENV_API_URL =
  typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL.trim()
    : '';

export const API_BASE_URL =
  ENV_API_URL ||
  Platform.select({
    android: `http://${LOCAL_WIFI_IP}:5001/api`,
    ios: `http://${LOCAL_WIFI_IP}:5001/api`,
    default: `http://${LOCAL_WIFI_IP}:5001/api`,
  });

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});
