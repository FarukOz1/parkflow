// "My plate" card on the My Vehicle tab: the driver points the phone camera at a
// plate, the same plate reader used at the entry gate reads it, and after a
// confirmation the plate on the driver's profile is replaced.
// The photo is only used for reading; it is not stored (KVKK).
import { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

export default function PlateScanCard() {
  const { data: me, refresh } = usePolling(api.me, 30000);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(null);       // last read result
  const [message, setMessage] = useState(null); // { text, kind: 'ok' | 'error' }

  const current = me?.vehicles?.[0]?.plate;

  async function pick(fromCamera) {
    setMessage(null);
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setMessage({ kind: 'error', text: 'Camera permission is needed to scan your plate.' });
    }
    const options = { mediaTypes: ['images'], base64: true, quality: 0.7 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    const image = asset.base64 ?? (asset.uri?.startsWith('data:') ? asset.uri : null);
    if (!image) return setMessage({ kind: 'error', text: 'Could not read the selected photo.' });
    setBusy(true);
    setScan(null);
    try {
      setScan(await api.plateScan(image));
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  async function savePlate() {
    setBusy(true);
    try {
      await api.setPlate(scan.plate);
      setMessage({ kind: 'ok', text: `Your plate is now ${scan.plate}.` });
      setScan(null);
      refresh();
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={styles.label}>My plate</Text>
      <View style={styles.plateBox}>
        <View style={styles.tr}><Text style={styles.trText}>TR</Text></View>
        <Text style={styles.plate}>{current ?? '—'}</Text>
      </View>

      {scan && (
        <View style={{ marginTop: space(4) }}>
          <View style={styles.frame}>
            <Image source={{ uri: `data:image/jpeg;base64,${scan.image}` }} style={styles.photo} resizeMode="contain" />
          </View>
          {scan.plate ? (
            <>
              <Text style={styles.readLabel}>Read from photo ({scan.ms} ms)</Text>
              <Text style={styles.readPlate}>{scan.plate}</Text>
              {scan.alreadyMine && <Text style={styles.ok}>This is already your plate ✓</Text>}
              {scan.ownedByOther && <Text style={styles.error}>This plate is linked to another account.</Text>}
              {!scan.alreadyMine && !scan.ownedByOther && (
                <Action label={busy ? 'Saving…' : `Use ${scan.plate} as my plate`} onPress={savePlate} disabled={busy} primary />
              )}
            </>
          ) : (
            <Text style={styles.error}>No plate found. Hold the phone closer and straight in front of the plate.</Text>
          )}
        </View>
      )}

      {message && <Text style={message.kind === 'ok' ? styles.ok : styles.error}>{message.text}</Text>}
      {busy && !scan && <ActivityIndicator color={colors.green} style={{ marginTop: space(3) }} />}

      <View style={styles.buttons}>
        {Platform.OS !== 'web' && (
          <Action label={busy ? 'Reading…' : 'Scan with camera'} onPress={() => pick(true)} disabled={busy} primary={!scan?.plate} />
        )}
        <Action label={Platform.OS === 'web' ? (busy ? 'Reading…' : 'Upload plate photo') : 'Choose photo'}
          onPress={() => pick(false)} disabled={busy} primary={Platform.OS === 'web' && !scan?.plate} />
      </View>
      <Text style={styles.note}>The photo is only used to read the plate and is not stored.</Text>
    </Card>
  );
}

function Action({ label, onPress, disabled, primary }) {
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
  label: { color: colors.muted, fontWeight: '600', marginBottom: space(2) },
  plateBox: { flexDirection: 'row', alignItems: 'stretch', alignSelf: 'flex-start', borderWidth: 2, borderColor: '#111', borderRadius: 8, overflow: 'hidden', backgroundColor: '#fff' },
  tr: { backgroundColor: '#1D4ED8', justifyContent: 'flex-end', paddingHorizontal: 6, paddingBottom: 4 },
  trText: { color: '#fff', fontWeight: '700', fontSize: 11 },
  plate: { fontSize: 26, fontWeight: '800', letterSpacing: 1.5, color: '#111', paddingHorizontal: space(3), paddingVertical: space(1.5) },
  frame: { backgroundColor: '#0F1712', borderRadius: radius.md, overflow: 'hidden', aspectRatio: 4 / 3 },
  photo: { width: '100%', height: '100%' },
  readLabel: { color: colors.muted, marginTop: space(3) },
  readPlate: { fontSize: 28, fontWeight: '800', letterSpacing: 1, color: colors.text, marginBottom: space(2) },
  ok: { color: colors.greenDark, fontWeight: '600', marginTop: space(2) },
  error: { color: colors.red, marginTop: space(2) },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(4) },
  btn: { flex: 1, borderRadius: radius.md, paddingVertical: space(3.5), alignItems: 'center' },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 15, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, marginTop: space(3) },
});
