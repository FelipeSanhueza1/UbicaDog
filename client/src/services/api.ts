import axios, { AxiosError, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

function resolveDefaultApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (configured && String(configured).trim()) {
    return String(configured).trim();
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return `${window.location.origin}/api`;
  }
  return 'http://localhost:5001/api';
}

const API_BASE_URL = resolveDefaultApiBaseUrl();

const REQUEST_TIMEOUT_MS = 35_000;
const MAX_RETRY_ATTEMPTS = 2;
const SLOW_REQUEST_THRESHOLD_MS = 3_200;
const WARMUP_MIN_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  __retryCount?: number;
  __skipSlowIndicator?: boolean;
  __slowTimerId?: ReturnType<typeof setTimeout>;
  __markedSlow?: boolean;
}

type SlowListener = (isSlow: boolean) => void;

const slowListeners = new Set<SlowListener>();
let activeSlowRequests = 0;
let lastWarmUpAt = 0;

function notifySlowListeners() {
  const isSlow = activeSlowRequests > 0;
  slowListeners.forEach((listener) => listener(isSlow));
}

export function subscribeSlowBackendStatus(listener: SlowListener): () => void {
  slowListeners.add(listener);
  listener(activeSlowRequests > 0);
  return () => {
    slowListeners.delete(listener);
  };
}

function clearSlowTracking(config?: RetryableRequestConfig) {
  if (!config) return;
  if (config.__slowTimerId !== undefined) {
    clearTimeout(config.__slowTimerId);
    config.__slowTimerId = undefined;
  }
  if (config.__markedSlow) {
    config.__markedSlow = false;
    activeSlowRequests = Math.max(0, activeSlowRequests - 1);
    notifySlowListeners();
  }
}

/**
 * Pure retry policy helper for Render Free cold-starts & transient database reconnects.
 * - Never retries 4xx validation/auth/domain errors.
 * - Retries idempotent GET/HEAD/OPTIONS on network errors, timeouts, or 502/503/504.
 * - Retries mutations (POST/PUT/PATCH/DELETE) ONLY on explicit 502/503/504 (or 502/503 for POST)
 *   where the gateway/DB rejected the request before executing business mutations.
 */
export function shouldRetryApiError(
  error: {
    code?: string;
    response?: { status?: number };
    config?: { method?: string; __retryCount?: number };
  },
  maxRetries = MAX_RETRY_ATTEMPTS
): boolean {
  const config = error?.config;
  if (!config) return false;

  const attempt = config.__retryCount ?? 0;
  if (attempt >= maxRetries) return false;

  const method = (config.method || 'get').toLowerCase();
  const status = error.response?.status;

  // Never retry client/domain errors (400, 401, 403, 404, 409, etc.)
  if (status !== undefined && status >= 400 && status < 500) {
    return false;
  }

  const isGatewayOrDbTransient = status === 502 || status === 503 || status === 504;
  const isNetworkOrTimeout = !error.response || error.code === 'ECONNABORTED';

  if (method === 'get' || method === 'head' || method === 'options') {
    return isGatewayOrDbTransient || isNetworkOrTimeout;
  }

  if (method === 'post') {
    // Only retry POST on explicit 502/503 (Render waking up or auth DB reconnect before controller executes)
    return status === 502 || status === 503;
  }

  // PUT / PATCH / DELETE are safe to retry on explicit 502/503/504 gateway errors
  return isGatewayOrDbTransient;
}

/**
 * Extracts a clear, user-friendly Spanish error message for dialogs and banners.
 */
export function getApiErrorMessage(err: unknown, fallback = 'Ocurrió un error inesperado. Intenta nuevamente.'): string {
  const axiosErr = err as AxiosError<{ error?: string; code?: string }>;
  const serverMessage = axiosErr?.response?.data?.error;
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return serverMessage;
  }

  const status = axiosErr?.response?.status;
  if (status === 502 || status === 503 || status === 504) {
    return 'El servidor en la nube se está despertando o reconectando. Tus datos siguen intactos; intenta nuevamente en unos segundos.';
  }
  if (axiosErr?.code === 'ECONNABORTED') {
    return 'La conexión tardó demasiado en responder (posible arranque en frío del servidor). Tus datos siguen aquí; intenta guardar de nuevo.';
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Sin conexión a internet. Verifica tu señal y vuelve a intentar sin cerrar esta ventana.';
  }
  if (axiosErr?.request && !axiosErr?.response) {
    return 'No pudimos conectar con el servidor en este momento. Tus datos siguen intactos; reintenta en unos segundos.';
  }

  return fallback;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
});

api.interceptors.request.use((rawConfig) => {
  const config = rawConfig as RetryableRequestConfig;
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('ubicadog_token') : null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (!config.__skipSlowIndicator && config.__slowTimerId === undefined) {
    config.__slowTimerId = setTimeout(() => {
      config.__markedSlow = true;
      activeSlowRequests += 1;
      notifySlowListeners();
    }, SLOW_REQUEST_THRESHOLD_MS);
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    clearSlowTracking(response.config as RetryableRequestConfig);
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config as RetryableRequestConfig | undefined;

    if (config && shouldRetryApiError(error)) {
      const nextAttempt = (config.__retryCount ?? 0) + 1;
      config.__retryCount = nextAttempt;
      const delayMs = nextAttempt === 1 ? 1200 : 2500;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return api.request(config);
    }

    clearSlowTracking(config);
    return Promise.reject(error);
  }
);

// Deduplicate identical simultaneous GET requests (e.g., App navbar counters + MapPage initial load)
const inFlightGets = new Map<string, Promise<AxiosResponse>>();
const rawGet = api.get.bind(api);

api.get = ((url: string, config?: AxiosRequestConfig) => {
  const tokenKey =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('ubicadog_token')
        ? 'auth'
        : 'anon'
      : 'anon';
  const paramsKey = config?.params ? JSON.stringify(config.params) : '';
  const dedupeKey = `${tokenKey}:${url}?${paramsKey}`;

  const existing = inFlightGets.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const reqPromise = rawGet(url, config).finally(() => {
    inFlightGets.delete(dedupeKey);
  });

  inFlightGets.set(dedupeKey, reqPromise);
  return reqPromise;
}) as typeof api.get;

/**
 * Silently wakes up the Render backend on app load or tab return after idle
 * so cold starts finish before the user submits a save/update form.
 */
export function warmUpBackend(force = false): void {
  const now = Date.now();
  if (!force && now - lastWarmUpAt < WARMUP_MIN_INTERVAL_MS) {
    return;
  }
  lastWarmUpAt = now;

  const config: AxiosRequestConfig & { __skipSlowIndicator?: boolean; __retryCount?: number } = {
    timeout: 15_000,
    __skipSlowIndicator: true,
    __retryCount: MAX_RETRY_ATTEMPTS, // Do not retry warmup pings
  };

  void rawGet('/ping', config).catch(() => {
    // Silent background warmup
  });
}
