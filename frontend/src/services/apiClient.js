import axios from 'axios';
import { tokenStore } from './tokenStore';
import { trackRequests } from './loadingProgress';

/**
 * Same-origin by default: the browser calls /api on the frontend's own domain, which Vite (dev)
 * or Vercel (production rewrite) forwards to the backend. Keeping one origin is what lets the
 * HttpOnly, SameSite=Strict refresh cookie work. Override only for special setups.
 */
const baseURL = import.meta.env.VITE_API_URL || '/api';

/**
 * Error raised by every API call, carrying the backend's error envelope:
 * { success: false, error: { code, message, details, requestId } }
 */
export class ApiClientError extends Error {
  constructor({ status, code, message, details, requestId, unconfirmed = false }) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    // True when a change was sent but no answer came back: it may or may not have been saved.
    this.unconfirmed = unconfirmed;
  }
}

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/**
 * Used when a failed response carries no message of ours (a proxy or host error page, or a
 * failed file download): a short sentence for the user, never the status line or raw body.
 */
const STATUS_MESSAGES = {
  400: 'That could not be done. Reload the page and try again.',
  401: 'Please sign in again.',
  403: 'You do not have permission to do this.',
  404: 'Not found.',
  408: 'This is taking too long. Try again.',
  409: 'That conflicts with a recent change. Reload and try again.',
  413: 'That file is too large.',
  429: 'Too many attempts. Please wait and try again.',
  502: 'Gradify is unavailable right now. Try again shortly.',
  503: 'Gradify is unavailable right now. Try again shortly.',
  504: 'This is taking too long. Try again.',
};

/**
 * A change (anything but a read) whose answer never arrived. The server keeps working after the
 * browser stops waiting, so the change may well have been saved: never tell the user it failed.
 */
const UNCONFIRMED_MESSAGE = 'Gradify could not confirm this in time. It may already be saved, so check before trying again.';
const isChange = (error) => !['get', 'head', 'options'].includes(String(error?.config?.method ?? 'get').toLowerCase());

/** Every failure becomes an ApiClientError whose `message` is safe to show to the user. */
export function toApiClientError(error) {
  if (error instanceof ApiClientError) return error;
  if (error.response) {
    const { status, data } = error.response;
    const payload = data?.error ?? {};
    // The host gave up waiting for the server (no message of ours): the change may have gone through.
    if ((status === 504 || status === 408) && !payload.message && isChange(error)) {
      return new ApiClientError({ status, code: 'TIMEOUT', message: UNCONFIRMED_MESSAGE, unconfirmed: true });
    }
    return new ApiClientError({
      status,
      code: payload.code ?? 'HTTP_ERROR',
      message: typeof payload.message === 'string' && payload.message ? payload.message : STATUS_MESSAGES[status] ?? GENERIC_MESSAGE,
      details: payload.details,
      requestId: payload.requestId,
    });
  }
  if (error.code === 'ECONNABORTED') {
    const change = isChange(error);
    return new ApiClientError({ status: 0, code: 'TIMEOUT', message: change ? UNCONFIRMED_MESSAGE : 'This is taking too long. Try again.', unconfirmed: change });
  }
  if (error.request || error.code === 'ERR_NETWORK') {
    // The connection dropped; a change may have reached the server before it did.
    return new ApiClientError({ status: 0, code: 'NETWORK_ERROR', message: 'No connection. Check your internet and try again.', unconfirmed: isChange(error) });
  }
  // Not a network failure at all (a bug while preparing the request or reading the reply).
  return new ApiClientError({ status: 0, code: 'CLIENT_ERROR', message: GENERIC_MESSAGE });
}

const commonConfig = {
  baseURL,
  withCredentials: true, // sends the HttpOnly refresh-token cookie
  // Longer than the server is ever allowed to work on one request (60 s), so the browser does not
  // give up on work that is still going to succeed. Slower jobs set their own, longer limit.
  timeout: 75000,
  headers: { 'Content-Type': 'application/json' },
};

/** Single, centrally configured HTTP client used by every API module. */
export const apiClient = axios.create(commonConfig);

/** Separate client for /auth/refresh so refreshing never re-enters the 401 interceptor. */
export const refreshClient = axios.create(commonConfig);

// Every request (and session refresh) drives the top progress bar.
trackRequests(apiClient);
trackRequests(refreshClient);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function performRefresh(attempt = 0) {
  try {
    const response = await refreshClient.post('/auth/refresh');
    const session = response.data.data;
    tokenStore.set(session.accessToken);
    return session;
  } catch (error) {
    const apiError = toApiClientError(error);
    // Another tab/request rotated the cookie a moment ago; the browser now holds the new one.
    if (apiError.code === 'REFRESH_RACE' && attempt < 2) {
      await delay(250);
      return performRefresh(attempt + 1);
    }
    throw apiError;
  }
}

let refreshInFlight = null;

/** Refreshes the session once, even if many requests ask at the same time. */
export function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

apiClient.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const apiError = toApiClientError(error);
    const config = error.config;

    const canRetry = apiError.status === 401 && config && !config.skipAuthRefresh && !config._retried;
    if (!canRetry) return Promise.reject(apiError);

    try {
      await refreshSession();
    } catch {
      tokenStore.notifySessionExpired();
      return Promise.reject(apiError);
    }
    config._retried = true;
    config.headers.Authorization = `Bearer ${tokenStore.get()}`;
    return apiClient(config);
  },
);
