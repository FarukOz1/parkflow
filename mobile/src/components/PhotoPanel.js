import { useState } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { formatTime } from '../format';
import { colors } from '../theme';
import { ParkingResult } from './SpaceCameraCard';

/** @typedef {{id:number, at:string, image:string, ms:number, cameraId?:string, plate?:string, status?:string, registered?:boolean,
 * bays?: Array<{plate?:string,space:string,status:string,applied?:{plate?:string,status:string,corrected?:boolean}}>, unassigned?: Array<{plate:string,spaceCode?:string}>}} Snapshot */

/** @param {{freeSpaces:string[], onChanged:()=>void}} props */
export default function PhotoPanel({ freeSpaces, onChanged }) {
  const [entry, setEntry] = useState(/** @type {Snapshot|null} */ (null));
  const [parking, setParking] = useState(/** @type {Snapshot|null} */ (null));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');

  /** @param {string} kind @param {boolean} camera */
  async function pick(kind, camera) {
    setError('');
    setBusy(kind);
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        return setError('Allow camera access or choose a photo from your library.');
      }
      const options = { base64: true, quality: kind === 'Entry' ? .8 : .85 };
      const result = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
      const asset = result.assets?.[0];
      if (!asset) return;
      const image = asset.base64 || (asset.uri.startsWith('data:') ? asset.uri : null);
      if (!image) return setError('Could not open this photo. Choose a JPG or PNG.');
      if (kind === 'Entry') {
        setEntry(await api.operator.entryPhoto(image));
        setParking(null);
      } else {
        setParking(await api.operator.spacePhoto(image));
      }
      onChanged();
    } catch (e) {
      setError(kind + ' upload failed. ' + (e instanceof Error ? e.message : 'Please try again.'));
    } finally {
      setBusy('');
    }
  }

  const plates = [...(parking?.bays ?? []).map(b => b.applied?.plate || b.plate),
    ...(parking?.unassigned ?? []).map(u => u.plate)].filter(Boolean);
  const mismatch = entry?.plate && plates.length > 0 && !plates.includes(entry.plate);
  return (
    <View style={s.panel}>
      <View style={s.row}>
        {['Entry', 'Parking'].map((kind, index) => {
          const item = index ? parking : entry;
          const label = index ? (plates.length > 1 ? plates.length + ' plates' : plates[0]) : entry?.plate;
          const status = index ? (parking?.bays?.length ? parking.bays.length + (parking.bays.length === 1 ? ' space read' : ' spaces read') : (parking?.unassigned?.[0]?.spaceCode ? 'Detected ' + parking.unassigned[0].spaceCode : 'No space code'))
            : entry?.status === 'duplicate' ? 'Already inside' : 'Entry recorded';
          return (
            <View key={kind} style={s.column}>
              <View style={s.titleRow}>
                <Text style={s.number}>{index + 1}</Text>
                <Text style={s.title}>{kind} photo</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={item?.image ? 'Enlarge ' + kind : 'Select ' + kind}
                style={s.frame} disabled={!!busy} onPress={() => item?.image ? setPreview(item.image) : pick(kind, false)}>
                {item?.image ? <Image style={s.image} resizeMode="contain" source={{ uri: 'data:image/jpeg;base64,' + item.image }} />
                  : <Text style={s.placeholder}>{index ? 'Car and space code' : 'Car at the gate'}</Text>}
              </Pressable>
              <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => pick(kind, false)}
                style={[s.upload, !!busy && { opacity: .6 }]}>
                <Text style={s.button}>{busy === kind ? 'Reading…' : 'Upload ' + kind.toLowerCase()}</Text>
              </Pressable>
              {Platform.OS !== 'web' && <Pressable disabled={!!busy} accessibilityRole="button" accessibilityLabel={'Take ' + kind + ' photo'}
                onPress={() => pick(kind, true)} style={s.camera}><Text style={s.link}>Take photo</Text></Pressable>}
              {item && (
                <View style={s.receipt}>
                  <Text style={s.plate}>{label || 'No plate read'}</Text>
                  <Text style={s.meta}>{label ? status : index && parking?.bays?.length ? status : 'Try a clearer photo'}</Text>
                  <Text style={s.meta}>{formatTime(item.at)} · {item.ms} ms</Text>
                  {!index && label ? <Text style={s.meta}>{entry?.registered ? 'Registered driver' : 'Guest vehicle'}</Text> : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
      {!!error && <Text style={s.error}>{error}</Text>}
      {!!mismatch && <Text style={s.error}>The plates differ. Check the vehicle records before continuing.</Text>}
      {parking && <ParkingResult key={parking.id} item={parking} freeSpaces={freeSpaces} onChanged={onChanged} />}
      {(entry || parking) && (
        <Pressable accessibilityRole="button" disabled={!!busy} style={s.camera}
          onPress={() => { setEntry(null); setParking(null); setError(''); }}>
          <Text style={s.link}>Clear photos</Text>
        </Pressable>
      )}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview('')}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close preview" style={s.overlay} onPress={() => setPreview('')}>
          {!!preview && <Image style={s.large} resizeMode="contain" source={{ uri: 'data:image/jpeg;base64,' + preview }} />}
          <Text style={s.button}>Close preview</Text>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: 'white', padding: 12, borderRadius: 18, marginBottom: 14 },
  row: { flexDirection: 'row', gap: 12 },
  column: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 36, marginBottom: 6 },
  title: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  number: { backgroundColor: '#DDF4E8', color: '#125639', fontWeight: '800', width: 23, lineHeight: 23, textAlign: 'center', borderRadius: 12, overflow: 'hidden' },
  frame: { borderRadius: 10, backgroundColor: '#EFF4F1', aspectRatio: 16/9, justifyContent: 'center', overflow: 'hidden' },
  placeholder: { textAlign: 'center', color: '#52665A', padding: 6, fontSize: 13 },
  image: { width: '100%', height: '100%', backgroundColor: '#14231B' },
  upload: { marginTop: 8, minHeight: 44, padding: 6, justifyContent: 'center', backgroundColor: colors.greenDark, borderRadius: 10 },
  button: { textAlign: 'center', color: 'white', fontWeight: '700' },
  camera: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.greenDark, fontWeight: '700', textAlign: 'center' },
  receipt: { marginTop: 8, gap: 3 },
  plate: { fontSize: 16, fontWeight: '800', color: colors.text },
  meta: { color: '#50645A', fontSize: 13 },
  error: { color: '#A53118', marginTop: 10, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: '#09150FEE', alignItems: 'center', justifyContent: 'center' },
  large: { width: '100%', height: '80%' },
});
