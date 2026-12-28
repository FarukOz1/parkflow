import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../auth';
import { go } from '../../navigation';
import HomeScreen from '../../screens/HomeScreen';

export default function Route() {
  const { user, signOut } = useAuth();

  if (!user) return null;
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <HomeScreen
        go={go}
        onSignOut={() => {
          signOut();
          router.replace('/login');
        }}
      />
    </SafeAreaView>
  );
}
