// Driver tabs (Figure 4.1.6). Every core task is at most three taps away (NFR3).
import { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import DemoScreen from '../../screens/DemoScreen';
import { Text } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import { useAuth } from '../../auth';
import { onNotificationTap, registerForPush } from '../../push';
import { colors } from '../../theme';

const icon = (glyph) => function TabIcon({ color }) {
  return <Text style={{ fontSize: 17, lineHeight: 20, color }}>{glyph}</Text>;
};
// Own label: in the fixed-height tab bar the default label shrinks below its
// line height and clips descenders ("y") on web, so it must not shrink.
const label = (text) => function TabLabel({ color, focused }) {
  return (
    <Text style={{ fontSize: 11, lineHeight: 14, flexShrink: 0, color, fontWeight: focused ? '700' : '500' }}
      numberOfLines={1}>{text}</Text>
  );
};
const tab = (title, glyph) => ({ title, tabBarIcon: icon(glyph), tabBarLabel: label(title) });

export default function TabLayout() {
  const { user, signOut } = useAuth();
  const demo = user?.canLookup ?? (user?.email === 'demo@parkflow.app');

  useEffect(() => {
    if (demo || user?.role !== 'driver') return undefined;
    registerForPush().then((r) => r.skipped && console.log('[push] skipped:', r.skipped));
    return onNotificationTap(() => router.navigate('/vehicle'));
  }, [user, demo]);

  if (!user) return <Redirect href="/login" />;
  if (user.role === 'operator') return <Redirect href="/operator" />;

  if (demo) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <DemoScreen onSignOut={() => { signOut(); router.replace('/login'); }} />
      </SafeAreaView>
    );
  }

  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.green,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
      sceneStyle: { backgroundColor: colors.bg },
    }}>
      <Tabs.Screen name="index" options={tab('Home', '⌂')} />
      <Tabs.Screen name="availability" options={tab('Availability', '▦')} />
      <Tabs.Screen name="map" options={tab('Map', '◫')} />
      <Tabs.Screen name="vehicle" options={tab('My Vehicle', '🚗')} />
    </Tabs>
  );
}
