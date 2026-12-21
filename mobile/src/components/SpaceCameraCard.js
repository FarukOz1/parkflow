import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

/** @typedef {import('./PhotoPanel').Snapshot} Snapshot */
/** @typedef {{freeSpaces:string[], onChanged:()=>void}} Props */
/** @type {Record<string,string>} */
const APPLIED = {
  parked: 'linked by plate',
  unchanged: 'already known',
  occupied: 'car, plate unreadable',
  free: 'free',
  skipped: '',
  'unknown-space': 'not in this car park',
};

/** @param {Props} props */
export default function SpaceCameraCard({ freeSpaces, onChanged }) {
  const { data: feed } = usePolling(api.operator.spaceFeed, 2500);
  const item = /** @type {Snapshot | undefined} */ (feed?.[0]);
  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Space cameras</Text>
        <Text style={styles.sub}>{item ? `${item.cameraId ?? 'Upload'} · ${item.ms} ms` : 'No photo yet'}</Text>
      </View>
      {item?.image && <Image source={{ uri: `data:image/jpeg;base64,${item.image}` }} style={styles.frame} resizeMode="contain" />}
      {item && <ParkingResult key={item.id} item={item} freeSpaces={freeSpaces} onChanged={onChanged} />}
    </Card>
  );
}

/** @param {Props & {item:Snapshot}} props */
export function ParkingResult({ item, freeSpaces, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [assigned, setAssigned] = useState(/** @type {Record<string,string>} */ ({}));

  /** @param {string} plate @param {string} spaceId */
  async function assign(plate, spaceId) {
    setBusy(true);
    setError('');
    try {
      const result = await api.operator.manualPark(plate, spaceId);
      setAssigned((a) => ({ ...a, [plate]: (result.plate || plate) + ' → ' + spaceId }));
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Assignment failed');
    } finally {
      setBusy(false);
    }
  }

  /** @param {{spaceCode?: string}} u */
  const choices = (u) => freeSpaces.filter((id) => !u.spaceCode || id.endsWith(`-${u.spaceCode}`));
  const bays = (item?.bays ?? []).filter((b) => b.applied?.status !== 'skipped' || b.plate);
  return (
    <>
      {bays.length > 0 && (
        <View style={styles.bays}>
          {bays.map((b) => (
            <View key={b.space} style={[styles.bay, b.status === 'free' ? styles.bayFree : styles.bayOcc]}>
              <Text style={styles.bayCode}>{b.space}</Text>
              <Text style={styles.bayPlate}>{b.status === 'free' ? 'free' : b.plate ?? 'plate ?'}</Text>
              {b.applied?.status && APPLIED[b.applied.status] ? <Text style={styles.bayNote}>{APPLIED[b.applied.status]}{b.applied.corrected ? ' (corrected)' : ''}</Text> : null}
            </View>
          ))}
        </View>
      )}

      {item?.unassigned?.map((u) => (
        <View key={u.plate} style={[styles.unassigned, !!assigned[u.plate] && { backgroundColor: colors.greenSoft }]}>
          {assigned[u.plate]
            ? <Text style={{ color: colors.greenDark, fontWeight: '700' }}>✓ {assigned[u.plate]}</Text>
            : (
              <>
                <Text style={styles.strong}>{u.plate} — {u.spaceCode ? `detected in ${u.spaceCode}` : 'no space sign in the photo'}</Text>
                <Text style={styles.muted}>{!choices(u).length ? 'No matching free space. Check Manual control.' : u.spaceCode ? 'Confirm the level' : 'Tap the parking space'}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(1.5), paddingVertical: space(1) }}>
                  {choices(u).map((id) => (
                    <Pressable disabled={busy} key={id} onPress={() => assign(u.plate, id)} style={styles.chip}><Text style={styles.chipText}>{id}</Text></Pressable>
                  ))}
                </ScrollView>
              </>
            )}
        </View>
      ))}

      {error && <Text style={styles.error}>{error}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(3), gap: space(2) },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  sub: { color: colors.muted, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  frame: { width: '100%', aspectRatio: 8 / 3, backgroundColor: '#0F1712', borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center' },
  bays: { flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5), marginTop: space(3) },
  bay: { flexBasis: '15%', flexGrow: 1, minWidth: 92, borderRadius: radius.sm, padding: space(2) },
  bayFree: { backgroundColor: colors.greenSoft, borderWidth: 1.5, borderColor: colors.green },
  bayOcc: { backgroundColor: colors.occupied },
  bayCode: { fontWeight: '800', color: colors.text },
  bayPlate: { fontWeight: '700', color: colors.text, fontSize: 12 },
  bayNote: { color: colors.muted, fontSize: 10.5 },
  unassigned: { marginTop: space(3), padding: space(3), borderRadius: radius.sm, backgroundColor: colors.amberSoft, gap: space(1) },
  strong: { fontWeight: '700', color: colors.text },
  muted: { color: colors.muted },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.green },
  chipText: { fontWeight: '700', color: colors.greenDark },
  error: { color: colors.red, marginTop: space(3) },
});
