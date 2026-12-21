// REST client for the ParkFlow backend (report Table 4.2.1).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// On a real phone "localhost" is the phone itself, so by default we use the IP of
// the computer running `expo start` (it also runs the backend). Override with
// EXPO_PUBLIC_API_URL=http://<ip>:3000/api when needed.
function defaultBaseUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && Platform.OS !== 'web') return `http://${host}:3000/api`;
  return 'http://localhost:3000/api';
}

export const BASE_URL = defaultBaseUrl();
let token = null;

export const setToken = (t) => { token = t; };

/** @param {string} path @param {{method?: string, body?: unknown}} [options] */
async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE_URL + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  levels: () => request('/levels'),
  tariff: () => request('/levels/tariff'),
  spaces: (levelId) => request(`/levels/${levelId}/spaces`),
  /** @param {string} plate */
  lookupSession: (plate) => request('/sessions/lookup', { method: 'POST', body: { plate } }),
  activeSession: () => request('/sessions/active'),
  history: () => request('/sessions/history'),
  confirm: (sessionId, spaceId) => request(`/sessions/${sessionId}/confirm`, { method: 'POST', body: { spaceId } }),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  me: () => request('/me'),
  plateScan: (image) => request('/me/plate-scan', { method: 'POST', body: { image } }),
  setPlate: (plate) => request('/me/plate', { method: 'PUT', body: { plate } }),
  setPushToken: (token) => request('/me/push-token', { method: 'POST', body: { token } }),
  operator: {
    overview: () => request('/operator/overview'),
    sessions: (state) => request(`/operator/sessions${state ? `?state=${state}` : ''}`),
    events: () => request('/operator/events?limit=30'),
    gate: () => request('/operator/gate'),
    gateLive: () => request('/operator/gate/live'),
    entryPhoto: (image) => request('/operator/entry-photo', { method: 'POST', body: { image } }),
    // space cameras: which plate is in which space
    map: () => request('/operator/map'),
    spaceFeed: () => request('/operator/space-feed'),
    spacePhoto: (image, cameraId) => request('/operator/space-photo', { method: 'POST', body: { image, cameraId } }),
    // manual system (logged in the operator_actions table)
    manualEntry: (plate) => request('/operator/manual/entry', { method: 'POST', body: { plate } }),
    manualPark: (plate, spaceId) => request('/operator/manual/park', { method: 'POST', body: { plate, spaceId } }),
    manualExit: (plate) => request('/operator/manual/exit', { method: 'POST', body: { plate } }),
    manualSpace: (spaceId, status) => request('/operator/manual/space', { method: 'POST', body: { spaceId, status } }),
    actions: () => request('/operator/actions?limit=15'),
  },
};
