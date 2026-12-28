import { SafeAreaView } from 'react-native-safe-area-context';
import { go } from '../../navigation';
import MyVehicleScreen from '../../screens/MyVehicleScreen';

export default function Route() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <MyVehicleScreen go={go} />
    </SafeAreaView>
  );
}
