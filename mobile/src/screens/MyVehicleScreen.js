import { router } from 'expo-router';
import { Text, View, StyleSheet } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { colors } from '../theme';
import { formatMoney, formatTime } from '../format';
import { CustomerPage, Columns, c, Notice, Section } from '../components/Customer';
import { Button } from '../components/ui';
import ParkingTicket from '../components/ParkingTicket';
import TariffCard from '../components/TariffCard';

/** @param {{go:typeof import('../navigation').go}} props */
export default function MyVehicleScreen({ go }) {
  const { data, error, refresh } = usePolling(api.activeSession);
  const { data: tariff, error: tariffError, refresh: reloadTariff } = usePolling(api.tariff, 60000);
  const v = /** @type {{session:import('../components/ParkingTicket').Visit|null}|null} */ (data)?.session;
  return (
    <CustomerPage title="Aracım">
      <Columns
        left={
          <>
            {error ? (
              <Notice text="Park kaydı yüklenemedi." retry={refresh} />
            ) : !data ? (
              <Notice text="Park kaydı kontrol ediliyor…" />
            ) : v ? (
              <ParkingTicket
                key={v.id}
                visit={v}
                refresh={refresh}
                openMap={() => go('map', { levelId: v.space?.levelId, mode: 'walk' })}
              />
            ) : (
              <View style={c.panel}>
                <Section glyph="car" title="Aktif park kaydınız yok" />
                <Text style={c.muted}>Girişte plakanız okunduğunda park bilgileriniz burada görünecek.</Text>
                <Button kind="secondary" icon="person" label="Plakamı yönet" onPress={() => go('account')} />
              </View>
            )}
            <Button
              kind="secondary"
              icon="search"
              label="Plakayla sorgula"
              onPress={() => router.push('/plaka')}
            />
            <History />
          </>
        }
        right={
          tariffError && !v?.tariff ? (
            <Notice text="Tarife alınamadı." retry={reloadTariff} />
          ) : (
            <TariffCard tariff={v?.tariff ?? tariff} currentBand={v?.feeBand} />
          )
        }
      />
    </CustomerPage>
  );
}

/** @typedef {{id:number,plate:string,space:string|null,entryTime:string,exitTime:string|null,estimatedFee:number|null}} Stay */
/** @param {{plate?:string}} props */
export function History({ plate }) {
  const { data, error, refresh } = usePolling(api.history, plate ? 4000 : 15000);
  const rows = /** @type {Stay[]|null} */ (data);
  const history = plate ? rows?.filter((h) => h.plate === plate) : rows;
  return (
    <View style={c.panel}>
      <Section glyph="card" title="Geçmiş parklar" />
      {error ? (
        <Notice text="Geçmiş alınamadı." retry={refresh} />
      ) : !history?.length ? (
        <Text style={c.muted}>{history ? 'Tamamlanmış park kaydı bulunamadı.' : 'Geçmiş yükleniyor…'}</Text>
      ) : (
        history.map((h) => (
          <View style={s.row} key={h.id}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={c.strong}>
                {h.plate}
                {h.space ? '   ·   ' + h.space : ''}
              </Text>
              <Text style={c.muted}>
                Giriş · {new Date(h.entryTime).toLocaleDateString('tr-TR')} {formatTime(h.entryTime)}
              </Text>
              <Text style={c.muted}>
                Çıkış ·{' '}
                {h.exitTime
                  ? new Date(h.exitTime).toLocaleDateString('tr-TR') + ' ' + formatTime(h.exitTime)
                  : '—'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 5 }}>
              <Text style={{ color: colors.greenDark, fontSize: 12, fontWeight: '700' }}>Çıkış yapıldı</Text>
              <Text style={c.strong}>{h.estimatedFee != null ? formatMoney(h.estimatedFee) : '—'}</Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}
const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 15,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
});
