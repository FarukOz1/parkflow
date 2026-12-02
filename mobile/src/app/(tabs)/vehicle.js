import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../auth';
import { go } from '../../navigation';
import MyVehicleScreen from '../../screens/MyVehicleScreen';

export default function Route() {
  const { user, signOut } = useAuth();
  const params = useLocalSearchParams();
  if (!user) return null;
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <MyVehicleScreen user={user} go={go} params={params}
        onSignOut={() => { signOut(); router.replace('/login'); }} />
    </SafeAreaView>
  );
}
