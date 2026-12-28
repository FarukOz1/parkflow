import { useState } from 'react';
import { Image, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { colors } from '../theme';
import { c, Notice, Section } from './Customer';
import { Button } from './ui';
import { Plate } from './ParkingTicket';

// Same rule as the backend (services/plate.js): city code 01-81, 1-3 letters, 2-4 digits.
const TR_PLATE = /^(0[1-9]|[1-7][0-9]|8[01])([A-Z]{1,3})(\d{2,4})$/;
/** @param {string} raw */
export function checkPlate(raw) {
  const compact = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const m = TR_PLATE.exec(compact);
  if (m) return { plate: `${m[1]} ${m[2]} ${m[3]}` };
  if (!compact) return { error: null };
  const city = Number(compact.slice(0, 2));
  if (/^\d\d/.test(compact) && (city < 1 || city > 81))
    return { error: `${compact.slice(0, 2)} geçerli bir il kodu değil (01–81).` };
  return { error: 'Plakanızı 34 ABC 123 biçiminde girin.' };
}

/** @typedef {{image:string,plate:string|null,ownedByOther:boolean}} Scan */
export default function PlateScanCard() {
  const { data, error, refresh } = usePolling(api.me, 15000);
  const current = /** @type {{vehicles:{plate:string}[]}|null} */ (data)?.vehicles[0]?.plate;
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [scan, setScan] = useState(/** @type {Scan|null} */ (null));
  const [message, setMessage] = useState('');
  const [edit, setEdit] = useState('');
  const checked = checkPlate(edit);
  const taken = checked.plate && checked.plate === scan?.plate && scan?.ownedByOther;
  function reset() {
    setMessage('');
    setEditing(false);
    setScan(null);
    setEdit('');
  }
  /** @param {boolean} camera */
  async function pick(camera) {
    reset();
    setBusy(true);
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        setMessage('Plaka okumak için kameraya izin verin.');
        return;
      }
      const options = /** @type {ImagePicker.ImagePickerOptions} */ ({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.7,
      });
      const result = await (camera
        ? ImagePicker.launchCameraAsync(options)
        : ImagePicker.launchImageLibraryAsync(options));
      const asset = result.assets?.[0];
      if (!asset) return;
      const image = asset.base64 ?? (asset.uri.startsWith('data:') ? asset.uri : null);
      if (!image) {
        setMessage('Fotoğraf açılamadı.');
        return;
      }
      const r = await api.plateScan(image);
      setScan(r);
      setEdit(r.plate ?? '');
      setEditing(true);
    } catch {
      setMessage('Fotoğraf okunamadı. Plakanızı elle girebilirsiniz.');
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || !checked.plate || taken || current === checked.plate) return;
    setBusy(true);
    try {
      await api.setPlate(checked.plate);
      reset();
      setMessage('Plakanız kaydedildi.');
      await refresh();
    } catch (e) {
      const reason = e instanceof Error ? e.message : '';
      setMessage(
        reason.includes('inside')
          ? 'Plakanızı otoparktan çıktıktan sonra değiştirebilirsiniz.'
          : reason.includes('linked')
            ? 'Bu plaka başka bir hesaba bağlı.'
            : 'Değişiklik kaydedilemedi. Tekrar deneyin.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={c.panel}>
      <Section glyph="car" title="Kayıtlı plakam" />
      {error ? (
        <Notice text="Plaka alınamadı." retry={refresh} />
      ) : current ? (
        <Plate plate={current} />
      ) : (
        <Text style={c.muted}>{data ? 'Kayıtlı plaka yok.' : 'Yükleniyor…'}</Text>
      )}
      {editing ? (
        <View style={c.stack}>
          {!!scan?.image && (
            <Image
              source={{ uri: 'data:image/jpeg;base64,' + scan.image }}
              style={s.preview}
              resizeMode="contain"
            />
          )}
          <Text style={c.muted}>
            {scan?.plate ? 'Okunan plakayı kontrol edip onaylayın.' : 'Yeni plakanızı girin.'}
          </Text>
          <TextInput
            accessibilityLabel="Yeni plaka"
            placeholder="34 ABC 123"
            value={edit}
            onChangeText={(text) => {
              setEdit(text.toUpperCase());
              setMessage('');
            }}
            style={s.input}
            maxLength={14}
            autoCapitalize="characters"
            editable={!busy}
            autoCorrect={false}
          />
          {!!(checked.error || taken || (current && checked.plate === current)) && (
            <Text accessibilityRole="alert" style={c.muted}>
              {checked.error || (taken ? 'Bu plaka başka bir hesaba bağlı.' : 'Bu plaka zaten size kayıtlı.')}
            </Text>
          )}
          <Button
            label={
              busy ? 'Kaydediliyor…' : checked.plate ? checked.plate + ' plakasını kaydet' : 'Plakayı kaydet'
            }
            icon="check"
            disabled={busy || !checked.plate || !!taken || checked.plate === current}
            onPress={save}
          />
          <Button label="Vazgeç" kind="secondary" onPress={reset} disabled={busy} />
        </View>
      ) : (
        <>
          {Platform.OS !== 'web' && (
            <Button icon="camera" label="Kamerayla tara" onPress={() => pick(true)} disabled={busy} />
          )}
          <Button
            label={busy ? 'Okunuyor…' : 'Plaka fotoğrafı yükle'}
            icon="upload"
            onPress={() => pick(false)}
            disabled={busy}
          />
          <Button
            label="Elle gir"
            kind="secondary"
            onPress={() => {
              reset();
              setEditing(true);
            }}
            disabled={busy}
          />
          <Text style={c.muted}>Fotoğraf yalnızca plaka okumak için kullanılır ve saklanmaz.</Text>
        </>
      )}
      {!!message && <Notice text={message} />}
    </View>
  );
}
const s = StyleSheet.create({
  preview: { aspectRatio: 16 / 9, width: '100%', borderRadius: 14, backgroundColor: colors.text },
  input: {
    fontSize: 21,
    fontWeight: '800',
    minHeight: 54,
    color: colors.text,
    borderWidth: 1.5,
    borderColor: colors.green,
    borderRadius: 14,
    paddingHorizontal: 14,
  },
});
