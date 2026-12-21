// Operator live view (FR10, Figure 4.1.8 "live status view"): occupancy per
// level, vehicles inside, sessions waiting for confirmation, latest camera events.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Bar, Card, ErrorNote } from '../components/ui';
import PhotoPanel from '../components/PhotoPanel';
import EntryCameraCard from '../components/EntryCameraCard';
import SpaceCameraCard from '../components/SpaceCameraCard';
import ManualControlCard from '../components/ManualControlCard';
import LotMapCard from '../components/LotMapCard';
import { formatTime, formatMoney } from '../format';
import { colors, space } from '../theme';

const MATCHED = { plate: 'space camera', time: 'time guess', manual: 'manual', driver: 'driver confirmed' };
const STATE_COLOR = { ENTERED: '#955300', UNCONFIRMED: '#955300', PARKED: colors.greenDark, CLOSED: colors.muted };

export default function OperatorScreen({ user, onSignOut }) {
  const [section, setSection] = useState('Vehicles');
  const [tab, setTab] = useState('inside');
  const { data: o, error, refresh: refreshOverview } = usePolling(api.operator.overview, 3000);
  const { data: sessions, refresh: refreshSessions } = usePolling(() => api.operator.sessions(tab === 'closed' ? 'CLOSED' : null), 3000, [tab]);
  const { data: events } = usePolling(api.operator.events, 3000);
  const { data: map, refresh: refreshMap } = usePolling(api.operator.map, 3000);
  const [plate, setPlate] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const freeSpaces = (map ?? []).flatMap((l) => l.spaces.filter((s) => s.status === 'free').map((s) => s.id));
  const pickSpace = (s) => {
    setSpaceId(s.id);
    setPlate(s.plate ?? '');
    setSection('Manual');
  };

  function refreshAll() {
    refreshMap();
    refreshOverview();
    refreshSessions();
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pad}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>ParkFlow</Text>
          <Text style={styles.muted}>Operator · {user.name}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onSignOut} hitSlop={10}><Text style={styles.link}>Sign out</Text></Pressable>
      </View>
      <ErrorNote error={error} />

      {o && (
        <View style={styles.kpis}>
          <Kpi label="Free" value={`${o.freeSpaces}/${o.totalSpaces}`} />
          <Kpi label="Occupancy" value={`${Math.round(o.occupancyRate * 100)}%`} />
          <Kpi label="Inside" value={o.sessions.entered + o.sessions.parked + o.sessions.unconfirmed} />
          <Kpi label="Pending" value={o.sessions.unconfirmed} warn={o.sessions.unconfirmed > 0} />
        </View>
      )}

      <PhotoPanel freeSpaces={freeSpaces} onChanged={refreshAll} />
      <View style={styles.tabs}>
        {['Vehicles', 'Lot', 'Manual', 'Cameras'].map((name) => (
          <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: section === name }}
            onPress={() => setSection(name)} style={[styles.tab, name === section && styles.active]}>
            <Text style={[styles.tabText, name === section && styles.link]}>{name}</Text>
          </Pressable>
        ))}
      </View>

      {section === 'Vehicles' && <>
        <View style={styles.segment}>
          {[['inside', 'Vehicles inside'], ['closed', 'Exited']].map(([k, label]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[styles.seg, tab === k && styles.segOn]}>
              <Text style={[styles.segText, tab === k && { color: '#fff' }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <Card>
          {sessions?.length === 0 && <Text style={styles.muted}>No records.</Text>}
          {sessions?.map((s) => (
            <View key={s.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{s.plate}</Text>
                <Text style={styles.muted}>
                  {s.space ?? (s.exitTime ? 'No space' : 'Waiting for space')}
                </Text>
                <Text style={styles.muted}>
                  In {formatTime(s.entryTime)}{s.parkedTime ? ` · Parked ${formatTime(s.parkedTime)}` : ''}{s.exitTime ? ` · Out ${formatTime(s.exitTime)}` : ''}
                </Text>
                <Text style={styles.small}>
                  {s.matchedBy ? `${MATCHED[s.matchedBy] ?? s.matchedBy}` : ''}{s.source && s.source !== 'gate' ? `${s.matchedBy ? ' · ' : ''}Entry via ${s.source}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={[styles.badge, { color: STATE_COLOR[s.state] }]}>{s.state}</Text>
                {s.estimatedFee != null && <Text style={styles.strong}>{!s.exitTime && 'Est. '}{formatMoney(s.estimatedFee, o?.tariff.currency)}</Text>}
              </View>
            </View>
          ))}
        </Card>
      </>}

      {section === 'Lot' && <>
        <LotMapCard map={map} onPick={pickSpace} selected={spaceId.toUpperCase()} />
        <Card>
          {o?.levels.map((l) => (
            <View key={l.id} style={{ marginBottom: space(3) }}>
              <View style={styles.between}>
                <Text style={styles.strong}>{l.name}</Text>
                <Text style={styles.muted}>{l.freeSpaces} free / {l.totalSpaces}</Text>
              </View>
              <Bar value={l.totalSpaces ? l.freeSpaces / l.totalSpaces : 0} />
            </View>
          ))}
          {o && (
            <Text style={styles.muted}>
              Tariff (from parking time): {o.tariff.bands
                ? o.tariff.bands.map((b) => `${b.label} ₺${b.fee}`).join(' · ')
                : `₺${o.tariff.first_hour_fee} first hour, ₺${o.tariff.hourly_fee} each started hour`}
            </Text>
          )}
        </Card>
      </>}
      {section === 'Manual' && (
        <ManualControlCard plate={plate} setPlate={setPlate} spaceId={spaceId} setSpaceId={setSpaceId} onChanged={refreshAll} />
      )}
      {section === 'Cameras' && <>
        <EntryCameraCard />
        <SpaceCameraCard freeSpaces={freeSpaces} onChanged={refreshAll} />
        <Text style={styles.section}>Camera events</Text>
        <Card>
          {events?.length === 0 && <Text style={styles.muted}>No camera events yet.</Text>}
          {events?.map((e) => (
            <View key={e.id} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: e.status === 'free' ? colors.green : colors.occupied }]} />
              <Text style={[styles.strong, { flex: 1 }]}>{e.level} · {e.code} → {e.status}</Text>
              <Text style={styles.muted}>{e.confidence != null ? `${Math.round(e.confidence * 100)}% · ` : ''}{formatTime(e.detectedAt)}</Text>
            </View>
          ))}
        </Card>
      </>}
    </ScrollView>
  );
}

function Kpi({ label, value, warn = false }) {
  return (
    <View style={styles.kpi}>
      <Text style={[styles.kpiValue, warn && { color: '#FFDD83' }]}>{value}</Text>
      <Text style={styles.metric}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: 14, width: '100%', maxWidth: 820, alignSelf: 'center', paddingBottom: 48 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 25, color: colors.text, fontWeight: '800', letterSpacing: -.6 },
  link: { fontWeight: '700', color: colors.greenDark },
  tabs: { flexDirection: 'row', marginBottom: 14, borderBottomWidth: 1, borderColor: colors.line },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderBottomWidth: 3, borderColor: 'transparent' },
  active: { borderColor: colors.greenDark },
  tabText: { fontSize: 14, fontWeight: '600', color: '#53655A' },
  kpis: { flexDirection: 'row', borderRadius: 14, backgroundColor: '#104C36', paddingVertical: 13, marginBottom: 14 },
  kpi: { flex: 1, alignItems: 'center', gap: 3 },
  kpiValue: { fontSize: 19, fontWeight: '800', color: 'white' },
  small: { fontSize: 12, color: '#53655A' },
  metric: { fontSize: 12, color: '#D5F2E5' },
  between: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space(1.5) },
  strong: { fontWeight: '700', color: colors.text },
  muted: { color: colors.muted },
  segment: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 999, padding: 4, marginBottom: space(3) },
  seg: { flex: 1, paddingVertical: space(2), borderRadius: 999, alignItems: 'center' },
  segOn: { backgroundColor: colors.greenDark },
  segText: { fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(2.5), borderBottomWidth: 1, borderBottomColor: colors.line, gap: space(2) },
  badge: { fontWeight: '700', fontSize: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  section: { fontSize: 18, fontWeight: '700', color: colors.text, marginVertical: space(2) },
});
