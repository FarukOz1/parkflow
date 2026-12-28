// Driver tabs (Figure 4.1.6). Every core task is at most three taps away (NFR3).
import { useEffect } from 'react';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import DemoScreen from '../../screens/DemoScreen';
import { Icon } from '../../components/Design';
import { Text, View } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import { useAuth } from '../../auth';
import { onNotificationTap, registerForPush } from '../../push';
import { colors } from '../../theme';

/** @typedef {import('react').ComponentProps<typeof Icon>['name']} Glyph */
/** @param {string} title @param {Glyph} glyph */
function tab(title, glyph) {
  return {
    title,
    /** @param {{color:import("react-native").ColorValue,focused:boolean}} props */
    tabBarIcon: ({ focused }) => (
      <View
        style={{
          width: 46,
          height: 29,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 12,
          backgroundColor: focused ? colors.greenSoft : 'transparent',
        }}
      >
        <Icon name={glyph} color={focused ? colors.greenDark : colors.muted} size={20} />
      </View>
    ),
    /** @param {{color:import("react-native").ColorValue,focused:boolean}} props */
    tabBarLabel: ({ color, focused }) => (
      <Text
        style={{
          minWidth: 60,
          textAlign: 'center',
          fontSize: 11,
          lineHeight: 15,
          flexShrink: 0,
          color,
          fontWeight: focused ? '700' : '500',
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {title}
      </Text>
    ),
  };
}

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();

  const { user, signOut } = useAuth();
  const demo = user?.canLookup ?? user?.email === 'demo@parkflow.app';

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
        <DemoScreen
          onSignOut={() => {
            signOut();
            router.replace('/login');
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.greenDark,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.line,
          paddingTop: 6,
          height: 64 + bottom,
          paddingBottom: bottom + 5,
        },
        tabBarLabelPosition: 'below-icon',
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={tab('Ana sayfa', 'home')} />
      <Tabs.Screen name="availability" options={tab('Doluluk', 'grid')} />
      <Tabs.Screen name="map" options={tab('Kat planı', 'map')} />
      <Tabs.Screen name="vehicle" options={tab('Aracım', 'car')} />
      <Tabs.Screen name="account" options={tab('Hesabım', 'person')} />
    </Tabs>
  );
}
