// "Space cameras" card on the operator panel: the latest picture of a space
// camera (or an uploaded photo) with every space and the plate read in it.
// Plates found without a readable space sign can be assigned to a space here.
// Pictures live in the server's memory only (KVKK), see backend spaceCamera.js.
import { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

const APPLIED = {
  parked: 'linked by plate',
  unchanged: 'already known',
  occupied: 'car, plate unreadable',
  free: 'free',
  skipped: '',
  'unknown-space': 'not in this car park',
};

export default function SpaceCameraCard({ freeSpaces = [], onChanged }) {
  const { data: feed, refresh } = usePolling(api.operator.spaceFeed, 2500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [assigned, setAssigned] = useState({});
  const item = feed?.[0];

  async function pick(fromCamera) {
    setError(null);
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Camera permission is needed to take a photo.');
    }
    const options = { mediaTypes: ['images'], base64: true, quality: 0.85 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    const image = asset.base64 ?? (asset.uri?.startsWith('data:') ? asset.uri : null);
    if (!image) return setError('Could not read the selected photo.');
    setBusy(true);
    try {
      await api.operator.spacePhoto(image);
      setAssigned({});
      await refresh();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function assign(plate, spaceId) {
    try {
      await api.operator.manualPark(plate, spaceId);
      setAssigned((a) => ({ ...a, [plate]: spaceId }));
      onChanged?.();
    } catch (e) {
      setError(e.message);
    }
  }

  const bays = (item?.bays ?? []).filter((b) => b.applied?.status !== 'skipped' || b.plate);
  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Space cameras</Text>
        <Text style={styles.sub}>{item ? `${item.cameraId ?? 'uploaded photo'} · ${item.ms} ms` : 'no picture yet'}</Text>
      </View>
      <View style={styles.frame}>
        {item?.image
          ? <Image source={{ uri: `data:image/jpeg;base64,${item.image}` }} style={styles.photo} resizeMode="contain" />
          : <Text style={styles.noImage}>Start the simulation (localhost:3000/sim) or upload a photo of parked cars</Text>}
      </View>

      {bays.length > 0 && (
        <View style={styles.bays}>
          {bays.map((b) => (
            <View key={b.space} style={[styles.bay, b.status === 'free' ? styles.bayFree : styles.bayOcc]}>
              <Text style={styles.bayCode}>{b.space}</Text>
              <Text style={styles.bayPlate} numberOfLines={1}>{b.status === 'free' ? 'free' : b.plate ?? 'plate ?'}</Text>
              {b.applied?.status && APPLIED[b.applied.status] ? <Text style={styles.bayNote} numberOfLines={1}>{APPLIED[b.applied.status]}{b.applied.corrected ? ' (corrected)' : ''}</Text> : null}
            </View>
          ))}
        </View>
      )}

      {item?.unassigned?.map((u) => (
        <View key={u.plate} style={styles.unassigned}>
          <Text style={styles.strong}>{u.plate} — no space sign in the photo</Text>
          {assigned[u.plate]
            ? <Text style={{ color: colors.greenDark, fontWeight: '700' }}>✓ assigned to {assigned[u.plate]}</Text>
            : (
              <>
                <Text style={styles.muted}>Tap the space it is parked in:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(1.5), paddingVertical: space(1) }}>
                  {freeSpaces.map((id) => (
                    <Pressable key={id} onPress={() => assign(u.plate, id)} style={styles.chip}><Text style={styles.chipText}>{id}</Text></Pressable>
                  ))}
                </ScrollView>
              </>
            )}
        </View>
      ))}

      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.buttons}>
        <Pressable onPress={() => pick(false)} disabled={busy} style={[styles.btn, styles.btnPrimary, busy && { opacity: 0.6 }]}>
          <Text style={[styles.btnText, { color: '#fff' }]}>{busy ? 'Reading spaces…' : 'Upload parking photo'}</Text>
        </Pressable>
        {Platform.OS !== 'web' && (
          <Pressable onPress={() => pick(true)} disabled={busy} style={[styles.btn, styles.btnSoft]}>
            <Text style={[styles.btnText, { color: colors.greenDark }]}>Take photo</Text>
          </Pressable>
        )}
      </View>
      {busy && <ActivityIndicator color={colors.green} style={{ marginTop: space(2) }} />}
      <Text style={styles.note}>The space number is read from the sign above each space, the plate from the car in it.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(3), gap: space(2) },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  sub: { color: colors.muted, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  frame: { width: '100%', aspectRatio: 8 / 3, backgroundColor: '#0F1712', borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  noImage: { color: '#9CA3AF', textAlign: 'center', padding: space(4) },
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
  chip: { paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 999, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.green },
  chipText: { fontWeight: '700', color: colors.greenDark },
  error: { color: colors.red, marginTop: space(3) },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(3) },
  btn: { flex: 1, borderRadius: radius.md, paddingVertical: space(3.5), alignItems: 'center' },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 15, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, marginTop: space(3) },
});
