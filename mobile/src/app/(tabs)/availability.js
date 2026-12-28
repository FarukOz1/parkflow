import { SafeAreaView } from 'react-native-safe-area-context';
import { go } from '../../navigation';
import AvailabilityScreen from '../../screens/AvailabilityScreen';

export default function Route() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <AvailabilityScreen go={go} />
    </SafeAreaView>
  );
}
