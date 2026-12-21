// My Vehicle (FR6, FR7, FR9) with the parking card from Figure 4.1.7 and the
// one-tap confirmation for UNCONFIRMED matches (report §4.1, WP4).
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Button, Card, ErrorNote, Title } from '../components/ui';
import { formatDuration, formatMoney, formatTime } from '../format';
import { colors, radius, space } from '../theme';
import PlateScanCard from '../components/PlateScanCard';
import TariffCard from '../components/TariffCard';

/** @param {{go: typeof import('../navigation').go, user: {email: string, canLookup?: boolean}, params?: unknown, onSignOut?: () => void}} props */
export default function MyVehicleScreen({ go }) {
  const { data, error, refresh } = usePolling(api.activeSession);
  const { data: tariff } = usePolling(api.tariff, 60000);
  const s = data?.session;

  async function confirm() {
    await api.confirm(s.id, s.space.id);
    refresh();
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space(5) }}>
      <Title sub={s?.plate || 'Your vehicle'}>My vehicle</Title>
      <ErrorNote error={error} />

      {!s && data && (
        <Card><Text style={styles.muted}>No active parking session for your saved plate.</Text></Card>
      )}

      {s && !s.space && (
        <Card style={{ backgroundColor: colors.amberSoft }}>
          <Text style={styles.stateTitle}>Entered at {formatTime(s.entryTime)}</Text>
          <Text style={styles.muted}>Waiting for the cameras to detect your parking space…</Text>
          <Text style={[styles.muted, { marginTop: space(2), fontWeight: '600' }]}>The fee starts when you park.</Text>
        </Card>
      )}

      {s?.space && (
        <Card>
          {s.state === 'UNCONFIRMED' ? (
            <View style={[styles.badge, { backgroundColor: colors.amberSoft }]}>
              <Text style={{ color: colors.amber, fontWeight: '700' }}>Please confirm your space</Text>
            </View>
          ) : (
            <View style={[styles.badge, { backgroundColor: colors.greenSoft }]}>
              <Text style={{ color: colors.greenDark, fontWeight: '700' }}>✓ Parking confirmed</Text>
            </View>
          )}
          <Text style={styles.spaceLabel}>Your car is at</Text>
          <Text style={styles.spaceBig}>{s.space.code}</Text>
          <Text style={styles.level}>{s.space.levelName} · Zone {s.space.zone}</Text>

          <View style={styles.stats}>
            <Stat label="Parked at" value={s.parkedTime ? formatTime(s.parkedTime) : '–'} />
            <Stat label="Parked for" value={formatDuration(s.durationMinutes)} />
            <Stat label="Fee now*" value={s.estimatedFee != null ? formatMoney(s.estimatedFee, s.currency) : '–'} />
          </View>
          {s.nextFeeAt ? (
            <View style={styles.next}>
              <Text style={styles.nextText}>
                {s.feeBand ? `${s.feeBand} band · ` : ''}becomes <Text style={{ fontWeight: '800' }}>{formatMoney(s.nextFee, s.currency)}</Text> at {formatTime(s.nextFeeAt)}
              </Text>
            </View>
          ) : null}
          <Text style={styles.note}>*Counted from the moment your car was parked (entry {formatTime(s.entryTime)}). Estimate based on the car park tariff, not the final bill.</Text>

          {s.state === 'UNCONFIRMED' ? (
            <Button label={`Yes, I'm at ${s.space.code}`} onPress={confirm} />
          ) : (
            <Button kind="secondary" label="Show on map" onPress={() => go('map', { levelId: s.space.levelId })} />
          )}
        </Card>
      )}

      <TariffCard tariff={s?.tariff ?? tariff} currentBand={s?.feeBand} />

      <SavedVehicle />
    </ScrollView>
  );
}

function SavedVehicle() {
  const { data: history } = usePolling(api.history, 15000);
  return (
    <>
      <PlateScanCard />
      {history?.length ? <Text style={styles.section}>Previous sessions</Text> : null}
      {history?.map((h) => (
        <Card key={h.id} style={styles.histRow}>
          <View>
            <Text style={styles.histSpace}>{h.space ?? '—'}</Text>
            <Text style={styles.muted}>{new Date(h.entryTime).toLocaleDateString()} · {formatTime(h.entryTime)}</Text>
          </View>
          <Text style={styles.histFee}>{h.estimatedFee != null ? formatMoney(h.estimatedFee) : ''}</Text>
        </Card>
      ))}
    </>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted, lineHeight: 20 },
  stateTitle: { fontWeight: '700', fontSize: 16, color: colors.text, marginBottom: space(1) },
  badge: { alignSelf: 'flex-start', paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 999, marginBottom: space(4) },
  spaceLabel: { color: colors.muted, fontWeight: '600' },
  spaceBig: { fontSize: 64, fontWeight: '800', color: colors.green, lineHeight: 72 },
  level: { fontSize: 16, color: colors.text, fontWeight: '600' },
  stats: { flexDirection: 'row', marginVertical: space(5), gap: space(2) },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: space(3) },
  statLabel: { color: colors.muted, fontSize: 12 },
  statValue: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 2 },
  note: { color: colors.muted, fontSize: 12, marginTop: -space(3), marginBottom: space(4) },
  next: { backgroundColor: colors.amberSoft, borderRadius: radius.md, padding: space(3), marginTop: -space(2), marginBottom: space(5) },
  nextText: { color: colors.amber, fontWeight: '600' },
  section: { fontSize: 18, fontWeight: '700', color: colors.text, marginVertical: space(2) },
  histRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space(4) },
  histSpace: { fontWeight: '700', color: colors.text, fontSize: 16 },
  histFee: { fontWeight: '700', color: colors.text },
});
