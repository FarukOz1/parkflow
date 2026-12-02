// Maps the screens' go('map', { levelId }) calls to Expo Router paths.
import { router } from 'expo-router';

const PATHS = { home: '/', availability: '/availability', map: '/map', vehicle: '/vehicle' };

export function go(tab, params) {
  router.navigate(params ? { pathname: PATHS[tab], params } : PATHS[tab]);
}
