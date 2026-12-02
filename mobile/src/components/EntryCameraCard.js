// "Entry camera" card on the operator panel (FR2 + FR10): the latest plate read
// at the gate with the plate boxed, and a button to upload / take a photo that
// goes through the same pipeline (plate reader -> session -> driver greeted).
// Snapshots live in the server's memory only (KVKK), see backend gateFeed.js.
import { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

const STATUS = {
  entered: { label: 'Entered', color: colors.green, bg: colors.greenSoft },
  duplicate: { label: 'Already inside', color: colors.amber, bg: colors.amberSoft },
  unreadable: { label: 'No plate found', color: colors.red, bg: '#FEE2E2' },
};

const timeWithSeconds = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function EntryCameraCard() {
  const { data: feed, refresh } = usePolling(api.operator.gate, 2000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);

  async function pick(fromCamera) {
    setError(null);
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Camera permission is needed to take a photo.');
    }
    const options = { mediaTypes: ['images'], base64: true, quality: 0.8 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    const image = asset.base64 ?? (asset.uri?.startsWith('data:') ? asset.uri : null);
    if (!image) return setError('Could not read the selected photo.');
    setBusy(true);
    try {
      await api.operator.entryPhoto(image);
      setSelected(null);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const items = feed ?? [];
  const current = items.find((i) => i.id === selected) ?? items[0];
  // a gate camera running in live mode (entry_camera.py --camera) streams a preview
  const { data: live } = usePolling(api.operator.gateLive, 700);
  const showLive = live?.image && selected == null;

  // wide screens (laptop/projector): photo on the left, details on the right
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const photo = showLive ? live.image : current?.image;

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Entry camera</Text>
        <View style={styles.live}>
          <View style={[styles.liveDot, !live && { backgroundColor: colors.muted }]} />
          <Text style={[styles.liveText, !live && { color: colors.muted }]}>{live ? 'LIVE CAMERA' : 'CAMERA OFF'}</Text>
        </View>
      </View>

      <View style={wide ? styles.row : null}>
        <View style={[styles.frame, wide ? styles.frameWide : styles.frameNarrow]}>
          {photo
            ? <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} resizeMode="contain" />
            : <Text style={styles.noImage}>{current ? 'No snapshot sent by the camera' : 'Waiting for the first vehicle…'}</Text>}
        </View>

        <View style={wide ? styles.side : { marginTop: space(3) }}>
          {current ? (
            <>
              <Text style={styles.lastLabel}>{showLive ? 'Last vehicle at the gate' : 'Vehicle'}</Text>
              <View style={styles.result}>
                <Text style={styles.plate}>{current.plate ?? '— — —'}</Text>
                <Badge {...STATUS[current.status]} />
              </View>
              <Text style={styles.meta}>
                {timeWithSeconds(current.at)}
                {current.ms ? ` · read in ${current.ms} ms` : ''}
                {' · '}{current.source === 'upload' ? 'uploaded photo' : 'gate camera'}
                {current.plate ? ` · ${current.registered ? 'registered driver (notified)' : 'guest vehicle'}` : ''}
              </Text>
            </>
          ) : (
            <Text style={styles.meta}>No vehicle yet. Start the gate camera or upload a car photo.</Text>
          )}

          {items.length > 1 && (
            <View style={styles.thumbs}>
              {items.map((i) => (
                <Pressable key={i.id} onPress={() => setSelected(selected === i.id ? null : i.id)}
                  style={[styles.thumb, i.id === current?.id && selected != null && styles.thumbOn]}>
                  {i.image
                    ? <Image source={{ uri: `data:image/jpeg;base64,${i.image}` }} style={styles.thumbImg} resizeMode="cover" />
                    : <View style={[styles.thumbImg, { backgroundColor: colors.line }]} />}
                  <Text style={styles.thumbText} numberOfLines={1}>{i.plate ?? '?'}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.buttons}>
            <ActionButton label={busy ? 'Reading plate…' : 'Upload car photo'} onPress={() => pick(false)} disabled={busy} primary />
            {Platform.OS !== 'web' && <ActionButton label="Take photo" onPress={() => pick(true)} disabled={busy} />}
          </View>
          {busy && <ActivityIndicator color={colors.green} style={{ marginTop: space(2) }} />}
          <Text style={styles.note}>Photos are kept in memory only (last 8), never in the database.</Text>
        </View>
      </View>
    </Card>
  );
}

function Badge({ label, color, bg }) {
  return <Text style={[styles.badge, { color, backgroundColor: bg }]}>{label}</Text>;
}

function ActionButton({ label, onPress, disabled, primary }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.btn, primary ? styles.btnPrimary : styles.btnSoft, { opacity: disabled ? 0.6 : pressed ? 0.85 : 1 }]}
    >
      <Text style={[styles.btnText, { color: primary ? '#fff' : colors.greenDark }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(3) },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.red },
  liveText: { fontSize: 12, fontWeight: '700', color: colors.red },
  frame: { backgroundColor: '#0F1712', borderRadius: radius.md, overflow: 'hidden', justifyContent: 'center' },
  frameWide: { width: 340, aspectRatio: 4 / 3 },
  frameNarrow: { width: '100%', aspectRatio: 16 / 9 },
  row: { flexDirection: 'row', gap: space(5), alignItems: 'flex-start' },
  side: { flex: 1, minWidth: 0 },
  photo: { width: '100%', height: '100%' },
  noImage: { color: '#9CA3AF', textAlign: 'center' },
  lastLabel: { color: colors.muted, fontWeight: '600' },
  result: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space(1), gap: space(2) },
  plate: { fontSize: 28, fontWeight: '800', letterSpacing: 1, color: colors.text, flexShrink: 1 },
  badge: { fontWeight: '700', fontSize: 12, paddingHorizontal: space(2.5), paddingVertical: space(1), borderRadius: 999, overflow: 'hidden' },
  meta: { color: colors.muted, marginTop: space(1) },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) },
  thumb: { width: 60, borderRadius: radius.sm, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  thumbOn: { borderColor: colors.green },
  thumbImg: { width: '100%', height: 36 },
  thumbText: { fontSize: 10, fontWeight: '600', color: colors.text, textAlign: 'center', paddingVertical: 2 },
  error: { color: colors.red, marginTop: space(3) },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(3) },
  btn: { flex: 1, borderRadius: radius.md, paddingVertical: space(3.5), alignItems: 'center' },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 15, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, marginTop: space(3) },
});
