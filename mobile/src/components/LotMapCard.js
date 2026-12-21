// Operator map: every space with the plate of the car in it (from the space
// cameras, the time-based matcher or a manual assignment). Tap a space to use
// it in the manual control card.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

const HOW = { plate: 'camera', manual: 'manual', time: 'time guess', driver: 'driver' };

export default function LotMapCard({ map, onPick, selected }) {
  const [levelId, setLevelId] = useState(null);
  if (!map?.length) return null;
  const level = map.find((l) => l.id === levelId) ?? map[0];
  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Where is which car</Text>
        <View style={styles.chips}>
          {map.map((l) => (
            <Pressable key={l.id} onPress={() => setLevelId(l.id)} style={[styles.chip, l.id === level.id && styles.chipOn]}>
              <Text style={[styles.chipText, l.id === level.id && { color: '#fff' }]}>{l.id} · {l.freeSpaces} free</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {['A', 'B'].map((zone) => (
        <View key={zone} style={styles.grid}>
          {level.spaces.filter((s) => s.zone === zone).map((s) => (
            <Pressable key={s.id} onPress={() => onPick?.(s)}
              style={[styles.slot, s.status === 'free' ? styles.free : s.plate ? styles.linked : styles.occupied,
                selected === s.id && styles.selected]}>
              <Text style={styles.code}>{s.code}</Text>
              <Text style={styles.plate} numberOfLines={1}>{s.status === 'free' ? 'free' : s.plate ?? 'car ?'}</Text>
              {s.matchedBy ? <Text style={styles.how}>{HOW[s.matchedBy] ?? s.matchedBy}</Text> : null}
            </Pressable>
          ))}
        </View>
      ))}
      <Text style={styles.legend}>Green: free · dark green: plate known · grey: occupied, car not identified yet</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space(2), marginBottom: space(3) },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  chips: { flexDirection: 'row', gap: space(1.5) },
  chip: { paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 999, backgroundColor: colors.bg },
  chipOn: { backgroundColor: colors.green },
  chipText: { fontWeight: '600', color: colors.text, fontSize: 13 },
  grid: { flexDirection: 'row', gap: space(1.5), marginBottom: space(2) },
  slot: { flex: 1, minHeight: 66, borderRadius: radius.sm, paddingVertical: space(1.5), paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center' },
  free: { backgroundColor: colors.greenSoft, borderWidth: 1.5, borderColor: colors.green },
  occupied: { backgroundColor: colors.occupied },
  linked: { backgroundColor: '#BBE5C8' },
  selected: { borderWidth: 2.5, borderColor: colors.text },
  code: { fontWeight: '800', color: colors.text },
  plate: { fontSize: 10.5, fontWeight: '700', color: colors.text },
  how: { fontSize: 9.5, color: colors.muted },
  legend: { color: colors.muted, fontSize: 12, marginTop: space(1) },
});
