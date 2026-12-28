import { useState } from 'react';
import { Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import { currentSite, api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { go } from '../navigation';
import { History } from '../screens/MyVehicleScreen';
import { CustomerPage, Notice, c } from '../components/Customer';
import PlateSearch from '../components/PlateSearch';
import ParkingTicket from '../components/ParkingTicket';
import { Button } from '../components/ui';

export default function PlateLookup() {
  const { user } = useAuth();
  const [input, setInput] = useState('');
  const [plate, setPlate] = useState('');
  if (!user) return <Redirect href="/login" />;
  if (user.role !== 'driver' || user.canLookup) return <Redirect href="/" />;
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <CustomerPage back={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        <View style={[c.stack, { width: '100%', maxWidth: 530, alignSelf: 'center' }]}>
          <Text style={c.muted}>{currentSite().name} · Yalnızca hesabınıza bağlı kayıtlar</Text>
          {plate ? (
            <>
              <MyVisits plate={plate} />
              <Button kind="secondary" icon="search" label="Tekrar sorgula" onPress={() => setPlate('')} />
            </>
          ) : (
            <PlateSearch personal {...{ input, setInput, setPlate }} />
          )}
        </View>
      </CustomerPage>
    </SafeAreaView>
  );
}

// The server scopes both endpoints to the signed-in driver. Do not use demo lookup here.
/** @param {{plate:string}} props */
function MyVisits({ plate }) {
  const { data, error, refresh } = usePolling(api.activeSession);
  const visit = /** @type {{session:import('../components/ParkingTicket').Visit|null}|null} */ (data)
    ?.session;
  return (
    <>
      {error ? (
        <Notice text="Park bilgileri alınamadı." retry={refresh} />
      ) : !data ? (
        <Notice text="Kayıtlar aranıyor…" />
      ) : visit?.plate === plate ? (
        <ParkingTicket
          key={visit.id}
          visit={visit}
          refresh={refresh}
          openMap={() => go('map', { levelId: visit.space?.levelId, mode: 'walk' })}
        />
      ) : (
        <View style={c.panel}>
          <Text style={c.title}>{plate}</Text>
          <Text style={c.muted}>
            Bu tesiste aktif park kaydınız yok.
          </Text>
        </View>
      )}
      <History plate={plate} />
    </>
  );
}
