import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../auth';
import { go } from '../../navigation';
import MapScreen from '../../screens/MapScreen';

export default function Route() {
  const { user, signOut } = useAuth();
  const params = useLocalSearchParams();
  if (!user) return null;
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <MapScreen user={user} go={go} params={params}
        onSignOut={() => { signOut(); router.replace('/login'); }} />
    </SafeAreaView>
  );
}
