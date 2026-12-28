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
let token = /** @type {string|null} */ (null);
/** @type {{id:string,name:string,lift?:string}} */
let site = { id: 'mall', name: 'ParkFlow Demo AVM' };
export const currentSite = () => site;
/** @param {{id:string,name:string,lift?:string}} next */
export function chooseSite(next) {
  site = next;
  token = null;
}


/** @param {string|null} t */
export const setToken = (t) => { token = t; };

/** @param {string} path @param {{method?: string, body?: unknown}} [options] */
async function request(path, { method = 'GET', body } = {}) {
  const base = BASE_URL.replace(/\/api\/?$/, '');
  const url = path === '/sites' ? base + '/api/sites' : base + '/sites/' + site.id + '/api' + path;
  const res = await fetch(url, {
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
  sites: () => request('/sites'),
  /** @param {string} query */
  guidance: (query) => request('/levels/guidance?' + query),
  /** @param {string} email @param {string} password */
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  levels: () => request('/levels'),
  tariff: () => request('/levels/tariff'),
  /** @param {string} levelId */
  spaces: (levelId) => request(`/levels/${levelId}/spaces`),
  /** @param {string} plate */
  lookupSession: (plate) => request('/sessions/lookup', { method: 'POST', body: { plate } }),
  activeSession: () => request('/sessions/active'),
  history: () => request('/sessions/history'),
  /** @param {number} sessionId @param {string} spaceId */
  confirm: (sessionId, spaceId) => request(`/sessions/${sessionId}/confirm`, { method: 'POST', body: { spaceId } }),
  /** @param {{name:string,email:string,password:string,plate:string}} body */
  register: (body) => request('/auth/register', { method: 'POST', body }),
  me: () => request('/me'),
  /** @param {string} image */
  plateScan: (image) => request('/me/plate-scan', { method: 'POST', body: { image } }),
  /** @param {string} plate */
  setPlate: (plate) => request('/me/plate', { method: 'PUT', body: { plate } }),
  /** @param {string} token */
  setPushToken: (token) => request('/me/push-token', { method: 'POST', body: { token } }),
  /** @param {{sessionId:number,plate:string,amount:number,outcome:string}} body */
  pay: body => request('/checkout/pay', { method: 'POST', body }),
  operator: {
    /** @param {string} plate */
    openGate: plate => request('/checkout/operator/open', { method: 'POST', body: { plate } }),
    /** @param {{ticket:string,plate:string}} grant */
    passGate: grant => request('/checkout/operator/pass', { method: 'POST', body: grant }),
    /** @param {number} days */
    report: (days) => request('/operator/management?days=' + days),
    overview: () => request('/operator/overview'),
    /** @param {string|null} state */
    sessions: (state) => request(`/operator/sessions?limit=500${state ? `&state=${state}` : ''}`),
    events: () => request('/operator/events?limit=30'),
    gate: () => request('/operator/gate'),
    gateLive: () => request('/operator/gate/live'),
    /** @param {string} image */
    entryPhoto: (image) => request('/operator/entry-photo', { method: 'POST', body: { image } }),
    // space cameras: which plate is in which space
    map: () => request('/operator/map'),
    spaceFeed: () => request('/operator/space-feed'),
    /** @param {string} image @param {string} [cameraId] */
    spacePhoto: (image, cameraId) => request('/operator/space-photo', { method: 'POST', body: { image, cameraId } }),
    // manual system (logged in the operator_actions table)
    /** @param {string} plate */
    manualEntry: (plate) => request('/operator/manual/entry', { method: 'POST', body: { plate } }),
    /** @param {string} plate @param {string} spaceId */
    manualPark: (plate, spaceId) => request('/operator/manual/park', { method: 'POST', body: { plate, spaceId } }),
    /** @param {string} plate */
    manualExit: (plate) => request('/operator/manual/exit', { method: 'POST', body: { plate } }),
    /** @param {string} spaceId @param {string} status */
    manualSpace: (spaceId, status) => request('/operator/manual/space', { method: 'POST', body: { spaceId, status } }),
    actions: () => request('/operator/actions?limit=15'),
  },
};
