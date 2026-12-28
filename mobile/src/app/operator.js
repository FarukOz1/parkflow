import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import { colors } from '../theme';
import OperatorScreen from '../screens/OperatorScreen';

export default function Operator() {
  const { user, signOut } = useAuth();
  if (!user) return <Redirect href="/login" />;
  if (user.role !== 'operator') return <Redirect href="/" />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <OperatorScreen
        user={user}
        onSignOut={() => {
          signOut();
          router.replace('/login');
        }}
      />
    </SafeAreaView>
  );
}
