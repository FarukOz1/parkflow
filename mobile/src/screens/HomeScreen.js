import { router } from 'expo-router';
import { Button } from '../components/ui';
import { View, Text, StyleSheet } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { CustomerPage, Columns, c, Notice, Section } from '../components/Customer';
import { Icon, Tap } from '../components/Design';
import CityLink from '../components/CityLink';
import Capacity from '../components/Capacity';
import ParkingTicket, { Plate } from '../components/ParkingTicket';
import { colors } from '../theme';

/** @param {{go:typeof import('../navigation').go,onSignOut:()=>void}} props */
export default function HomeScreen({ go, onSignOut }) {
  const { data, error, refresh } = usePolling(api.activeSession);
  const session = /** @type {{session:import('../components/ParkingTicket').Visit|null}|null} */ (data)
    ?.session;
  const map = (/** @type {string} */ id) => go('map', { levelId: id, mode: 'drive' });
  const card = error ? (
    <Notice text="Park kaydı alınamadı." retry={refresh} />
  ) : !data ? (
    <Notice text="Park kaydı kontrol ediliyor…" />
  ) : session ? (
    <ParkingTicket
      key={session.id}
      visit={session}
      refresh={refresh}
      openMap={() => go('map', { levelId: session.space?.levelId, mode: 'walk' })}
      onDetails={() => go('vehicle')}
    />
  ) : (
    <SavedCar go={go} />
  );
  return (
    <CustomerPage onSignOut={onSignOut}>
      <View style={c.stack}>
        {!session && <CityLink />}
        <Columns
          left={card}
          right={
            <>
              <Capacity openMap={map} />
              {!!session && <CityLink compact />}
            </>
          }
        />
      </View>
    </CustomerPage>
  );
}

/** @param {{go:typeof import('../navigation').go}} props */
export function SavedCar({ go }) {
  const { data, error, refresh } = usePolling(api.me, 6000);
  const plate = /** @type {{vehicles:{plate:string}[]}|null} */ (data)?.vehicles[0]?.plate;
  return (
    <View style={c.panel}>
      <Section glyph="car" title="Aracım" />
      {error ? (
        <Notice text="Plaka bilgisi alınamadı." retry={refresh} />
      ) : (
        <>
          <View style={s.vehicle}>
            {plate ? (
              <Plate plate={plate} />
            ) : (
              <Text style={c.strong}>{data ? 'Kayıtlı plaka yok' : 'Yükleniyor…'}</Text>
            )}
            <Text style={c.muted}>
              {plate
                ? 'Aktif park kaydınız yok. Park ettiğinizde yeriniz ve ücretiniz burada görünecek.'
                : 'Plakanızı Hesabım bölümünden yönetebilirsiniz.'}
            </Text>
          </View>
          <Button
            label="Plakayla sorgula"
            kind="secondary"
            icon="search"
            onPress={() => router.push('/plaka')}
          />
          <Tap style={s.link} onPress={() => go(plate ? 'vehicle' : 'account')}>
            <Text style={c.action}>{plate ? 'Tarife ve park geçmişi' : 'Plakamı yönet'}</Text>
            <Icon name="arrow" size={19} />
          </Tap>
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  vehicle: {
    paddingHorizontal: 15,
    paddingVertical: 14,
    backgroundColor: '#F1F6FA',
    borderRadius: 14,
    gap: 10,
  },
  link: {
    flexDirection: 'row',
    minHeight: 45,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingTop: 7,
  },
});
