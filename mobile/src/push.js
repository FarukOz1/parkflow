// Push notifications (FR8): "Parking confirmed", "Please confirm your space".
//
// Requirements (Expo SDK 58):
// * a physical phone (or iOS simulator / Android emulator with Play services),
// * a development build – Expo Go on Android has no remote push since SDK 53,
// * an EAS project id: run `npx eas-cli@latest init` once, it writes
//   expo.extra.eas.projectId into app.json.
// When any of these is missing we skip push silently; the app still updates by
// polling every few seconds, so nothing breaks.
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { api } from './api/client';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function registerForPush() {
  if (Platform.OS === 'web' || !Device.isDevice) return { skipped: 'not a phone' };
  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) return { skipped: 'no EAS projectId in app.json (run: npx eas-cli@latest init)' };

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('parking', {
        name: 'Parking updates',
        // eslint-disable-next-line import/namespace -- exported via "export *" from the types module
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#16A34A',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return { skipped: 'permission denied' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.setPushToken(token);
    return { token };
  } catch (e) {
    return { skipped: e instanceof Error ? e.message : String(e) }; // e.g. Expo Go on Android
  }
}

// Open "My Vehicle" when the driver taps a parking notification.
/** @param {(data:unknown)=>void} handler */
export function onNotificationTap(handler) {
  if (Platform.OS === 'web') return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((response) =>
    handler(response.notification.request.content.data ?? {}));
  return () => sub.remove();
}
