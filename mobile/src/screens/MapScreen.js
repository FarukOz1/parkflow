// Parking Map (FR5): selected level, free spaces in green, my car highlighted.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card, ErrorNote, Title } from '../components/ui';
import { colors, radius, space } from '../theme';

export default function MapScreen({ params }) {
  const { data: levels } = usePolling(api.levels, 10000);
  // A level chosen with the chips wins until the screen is opened with a new
  // levelId (e.g. "Show on map" from My Vehicle).
  const [picked, setPicked] = useState({ param: params?.levelId, id: null });
  const levelId = (picked.param === params?.levelId && picked.id) || params?.levelId || 'B1';
  const setLevelId = (id) => setPicked({ param: params?.levelId, id });
  const { data, error } = usePolling(() => api.spaces(levelId), 4000, [levelId]);
  const { data: active } = usePolling(api.activeSession);
  const mySpace = active?.session?.space?.id;

  const zones = {};
  data?.spaces.forEach((s) => { (zones[s.zone] ??= []).push(s); });

  return (
    <ScrollView contentContainerStyle={{ padding: space(5) }}>
      <Title sub="Tap a level to switch">Parking map</Title>
      <View style={styles.chips}>
        {levels?.map((l) => (
          <Pressable key={l.id} onPress={() => setLevelId(l.id)}
            style={[styles.chip, l.id === levelId && styles.chipOn]}>
            <Text style={[styles.chipText, l.id === levelId && { color: '#fff' }]}>{l.id} · {l.freeSpaces} free</Text>
          </Pressable>
        ))}
      </View>
      <ErrorNote error={error} />

      {Object.entries(zones).map(([zone, spaces]) => (
        <Card key={zone}>
          <Text style={styles.zone}>Zone {zone}</Text>
          <View style={styles.grid}>
            {spaces.map((s) => {
              const mine = s.id === mySpace;
              return (
                <View key={s.id} style={[styles.slot,
                  s.status === 'free' ? styles.free : styles.occupied, mine && styles.mine]}>
                  <Text style={[styles.slotCode, s.status === 'free' && { color: colors.greenDark }, mine && { color: '#fff' }]}>
                    {s.code}
                  </Text>
                  <Text style={[styles.slotState, mine && { color: '#fff' }]}>{mine ? 'My car' : s.status === 'free' ? 'Free' : '•'}</Text>
                </View>
              );
            })}
          </View>
          <View style={styles.lane}><Text style={styles.laneText}>← driving lane →</Text></View>
        </Card>
      ))}

      <View style={styles.legend}>
        <Legend color={colors.greenSoft} border={colors.green} label="Free" />
        <Legend color={colors.occupied} label="Occupied" />
        <Legend color={colors.greenDark} label="My car" />
      </View>
    </ScrollView>
  );
}

function Legend({ color, border, label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: space(4) }}>
      <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: color, borderWidth: border ? 1 : 0, borderColor: border, marginRight: 6 }} />
      <Text style={{ color: colors.muted }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space(4) },
  chip: { paddingVertical: space(2), paddingHorizontal: space(4), borderRadius: 999, backgroundColor: colors.card, marginRight: space(2), borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontWeight: '600', color: colors.text },
  zone: { fontWeight: '700', color: colors.muted, marginBottom: space(3) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  slot: { width: 64, height: 84, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  free: { backgroundColor: colors.greenSoft, borderWidth: 1.5, borderColor: colors.green },
  occupied: { backgroundColor: colors.occupied },
  mine: { backgroundColor: colors.greenDark, borderWidth: 0 },
  slotCode: { fontSize: 17, fontWeight: '800', color: colors.text },
  slotState: { fontSize: 11, color: colors.muted, marginTop: 2 },
  lane: { marginTop: space(3), borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.line, paddingTop: space(2), alignItems: 'center' },
  laneText: { color: colors.muted, fontSize: 12 },
  legend: { flexDirection: 'row', justifyContent: 'center', marginTop: space(2) },
});
