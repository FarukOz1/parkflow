// Operator live view (FR10, Figure 4.1.8 "live status view"): occupancy per
// level, vehicles inside, sessions waiting for confirmation, latest camera events.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Bar, Card, ErrorNote, Title } from '../components/ui';
import EntryCameraCard from '../components/EntryCameraCard';
import SpaceCameraCard from '../components/SpaceCameraCard';
import ManualControlCard from '../components/ManualControlCard';
import LotMapCard from '../components/LotMapCard';
import { formatTime } from '../format';
import { colors, radius, space } from '../theme';

const MATCHED = { plate: 'space camera', time: 'time guess', manual: 'manual', driver: 'driver confirmed' };
const STATE_COLOR = { ENTERED: colors.amber, UNCONFIRMED: colors.amber, PARKED: colors.green, CLOSED: colors.muted };

export default function OperatorScreen({ user, onSignOut }) {
  const [tab, setTab] = useState('inside');
  const { data: o, error } = usePolling(api.operator.overview, 3000);
  const { data: sessions } = usePolling(() => api.operator.sessions(tab === 'closed' ? 'CLOSED' : null), 3000, [tab]);
  const { data: events } = usePolling(api.operator.events, 3000);
  const { data: map, refresh: refreshMap } = usePolling(api.operator.map, 3000);
  const [plate, setPlate] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const freeSpaces = (map ?? []).flatMap((l) => l.spaces.filter((s) => s.status === 'free').map((s) => s.id));
  const pickSpace = (s) => { setSpaceId(s.id); if (s.plate) setPlate(s.plate); };

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable onPress={onSignOut} style={styles.signOut}><Text style={styles.muted}>Sign out</Text></Pressable>
      <Title sub={`Operator · ${user.name}`}>Live status</Title>
      <ErrorNote error={error} />

      {o && (
        <View style={styles.kpis}>
          <Kpi label="Free" value={`${o.freeSpaces}/${o.totalSpaces}`} />
          <Kpi label="Occupancy" value={`${Math.round(o.occupancyRate * 100)}%`} />
          <Kpi label="Inside" value={o.sessions.entered + o.sessions.parked + o.sessions.unconfirmed} />
          <Kpi label="To confirm" value={o.sessions.unconfirmed} warn={o.sessions.unconfirmed > 0} />
        </View>
      )}

      <EntryCameraCard />
      <SpaceCameraCard freeSpaces={freeSpaces} onChanged={refreshMap} />
      <LotMapCard map={map} onPick={pickSpace} selected={spaceId.toUpperCase()} />
      <ManualControlCard plate={plate} setPlate={setPlate} spaceId={spaceId} setSpaceId={setSpaceId} onChanged={refreshMap} />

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
                {formatTime(s.entryTime)}{s.exitTime ? ` → ${formatTime(s.exitTime)}` : ''} · {s.space ?? 'looking for space'}
                {s.matchedBy ? ` · ${MATCHED[s.matchedBy] ?? s.matchedBy}` : ''}{s.source && s.source !== 'gate' ? ` · entry: ${s.source}` : ''}
              </Text>
            </View>
            <Text style={[styles.badge, { color: STATE_COLOR[s.state] }]}>{s.state}</Text>
          </View>
        ))}
      </Card>

      <Text style={styles.section}>Camera events</Text>
      <Card>
        {events?.slice(0, 12).map((e) => (
          <View key={e.id} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: e.status === 'free' ? colors.green : colors.occupied }]} />
            <Text style={[styles.strong, { flex: 1 }]}>{e.level} · {e.code} → {e.status}</Text>
            <Text style={styles.muted}>{e.confidence != null ? `${Math.round(e.confidence * 100)}% · ` : ''}{formatTime(e.detectedAt)}</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

function Kpi({ label, value, warn }) {
  return (
    <View style={[styles.kpi, warn && { backgroundColor: colors.amberSoft }]}>
      <Text style={[styles.kpiValue, warn && { color: colors.amber }]}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space(5) },
  signOut: { position: 'absolute', right: space(5), top: space(6), zIndex: 1 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) },
  kpi: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.card, borderRadius: radius.md, padding: space(4) },
  kpiValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  between: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space(1.5) },
  strong: { fontWeight: '700', color: colors.text },
  muted: { color: colors.muted },
  segment: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 999, padding: 4, marginBottom: space(3) },
  seg: { flex: 1, paddingVertical: space(2), borderRadius: 999, alignItems: 'center' },
  segOn: { backgroundColor: colors.green },
  segText: { fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(2.5), borderBottomWidth: 1, borderBottomColor: colors.line, gap: space(2) },
  badge: { fontWeight: '700', fontSize: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  section: { fontSize: 18, fontWeight: '700', color: colors.text, marginVertical: space(2) },
});
