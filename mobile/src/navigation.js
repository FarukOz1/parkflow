// Maps the screens' go('map', { levelId }) calls to Expo Router paths.
import { router } from 'expo-router';

const PATHS = {
  account: '/account',
  home: '/',
  availability: '/availability',
  map: '/map',
  vehicle: '/vehicle',
};

/** @param {keyof typeof PATHS} tab @param {Record<string,string|undefined>} [params] */
export function go(tab, params) {
  router.navigate(params ? { pathname: PATHS[tab], params } : PATHS[tab]);
}
