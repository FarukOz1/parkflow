import { MotionProvider } from '../components/Design';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../auth';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MotionProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="operator" />
          </Stack>
        </AuthProvider>
      </MotionProvider>
    </SafeAreaProvider>
  );
}
