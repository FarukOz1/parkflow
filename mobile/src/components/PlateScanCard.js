// "My plate" card on the My Vehicle tab: the driver points the phone camera at a
// plate, the same plate reader used at the entry gate reads it, and after a
// confirmation the plate on the driver's profile is replaced.
// The photo is only used for reading; it is not stored (KVKK).
import { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

// Same rule as the backend (services/plate.js): city code 01-81, 1-3 letters, 2-4 digits.
const TR_PLATE = /^(0[1-9]|[1-7][0-9]|8[01])([A-Z]{1,3})(\d{2,4})$/;
export function checkPlate(raw) {
  const compact = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = TR_PLATE.exec(compact);
  if (m) return { plate: `${m[1]} ${m[2]} ${m[3]}` };
  if (!compact) return { error: null };
  const city = Number(compact.slice(0, 2));
  if (/^\d\d/.test(compact) && (city < 1 || city > 81)) return { error: `${compact.slice(0, 2)} is not a Turkish city code (01-81).` };
  return { error: 'Use the Turkish format, e.g. 34 ABC 123.' };
}

export default function PlateScanCard() {
  const { data: me, refresh } = usePolling(api.me, 30000);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(null);       // last read result
  const [message, setMessage] = useState(null); // { text, kind: 'ok' | 'error' }
  const [edit, setEdit] = useState('');          // the read plate, can be corrected by the driver
  const checked = checkPlate(edit);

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
      const r = await api.plateScan(image);
      setScan(r);
      setEdit(r.plate ?? '');
    } catch (e) {
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  async function savePlate() {
    if (!checked.plate) return;
    setBusy(true);
    try {
      await api.setPlate(checked.plate);
      setMessage({ kind: 'ok', text: `Your plate is now ${checked.plate}.` });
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
          <Text style={styles.readLabel}>
            {scan.plate ? `Read from photo (${scan.ms} ms) · wrong? correct it below` : 'No plate found in the photo · type it below or try a closer photo'}
          </Text>
          <TextInput
            value={edit}
            onChangeText={setEdit}
            placeholder="34 ABC 123"
            autoCapitalize="characters"
            autoCorrect={false}
            style={[styles.readPlate, styles.input, checked.error && { borderColor: colors.red }]}
          />
          {checked.error && <Text style={styles.error}>{checked.error}</Text>}
          {checked.plate && checked.plate === scan.plate && scan.alreadyMine && <Text style={styles.ok}>This is already your plate ✓</Text>}
          {checked.plate && checked.plate === scan.plate && scan.ownedByOther && <Text style={styles.error}>This plate is linked to another account.</Text>}
          {checked.plate && !(checked.plate === scan.plate && (scan.alreadyMine || scan.ownedByOther)) && (
            <Action label={busy ? 'Saving…' : `Use ${checked.plate} as my plate`} onPress={savePlate} disabled={busy} primary />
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
  input: { borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: space(3), paddingVertical: space(2),
    marginTop: space(2), backgroundColor: '#fff' },
  ok: { color: colors.greenDark, fontWeight: '600', marginTop: space(2) },
  error: { color: colors.red, marginTop: space(2) },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(4) },
  btn: { flex: 1, borderRadius: radius.md, paddingVertical: space(3.5), alignItems: 'center' },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 15, fontWeight: '600' },
  note: { color: colors.muted, fontSize: 12, marginTop: space(3) },
});
