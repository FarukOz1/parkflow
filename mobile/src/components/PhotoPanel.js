import { PhotoGuide } from './OperatorArt';
import { Tap, Icon } from '../components/Design';
import { useState } from 'react';
import { Image, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api/client';
import { formatTime } from '../format';
import { colors } from '../theme';
import { ParkingResult } from './SpaceCameraCard';

/** @typedef {{id:number, at:string, source?:string, live?:boolean, image:string, ms:number, cameraId?:string, plate?:string, status?:string, registered?:boolean,
 * bays?: Array<{plate?:string,space:string,status:string,applied?:{plate?:string,status:string,corrected?:boolean}}>, unassigned?: Array<{plate:string,spaceCode?:string}>}} Snapshot */

/** @param {{freeSpaces:string[], onChanged:()=>void,onManual:(plate:string)=>void}} props */
export default function PhotoPanel({ freeSpaces, onChanged, onManual }) {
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
        return setError('Kamera izni verin veya galeriden fotoğraf seçin.');
      }
      const options = { base64: true, quality: kind === 'Entry' ? 0.8 : 0.85 };
      const result = await (camera
        ? ImagePicker.launchCameraAsync(options)
        : ImagePicker.launchImageLibraryAsync(options));
      const asset = result.assets?.[0];
      if (!asset) return;
      const image = asset.base64 || (asset.uri.startsWith('data:') ? asset.uri : null);
      if (!image) return setError('Fotoğraf açılamadı. JPG veya PNG seçin.');
      if (kind === 'Entry') {
        setEntry(await api.operator.entryPhoto(image));
        setParking(null);
      } else {
        setParking(await api.operator.spacePhoto(image));
      }
      onChanged();
    } catch (e) {
      setError('Fotoğraf yüklenemedi. ' + (e instanceof Error ? e.message : 'Tekrar deneyin.'));
    } finally {
      setBusy('');
    }
  }

  const plates = [
    ...(parking?.bays ?? []).map((b) => b.applied?.plate || b.plate),
    ...(parking?.unassigned ?? []).map((u) => u.plate),
  ].filter(Boolean);
  const mismatch = entry?.plate && plates.length > 0 && !plates.includes(entry.plate);
  return (
    <View style={s.panel}>
      <View style={s.row}>
        {['Entry', 'Parking'].map((kind, index) => {
          const name = index ? 'Park' : 'Giriş';
          const item = index ? parking : entry;
          const label = index ? (plates.length > 1 ? plates.length + ' plaka' : plates[0]) : entry?.plate;
          const status = index
            ? parking?.bays?.length
              ? parking.bays.length + ' park yeri okundu'
              : parking?.unassigned?.[0]?.spaceCode
                ? 'Yer ' + parking.unassigned[0].spaceCode
                : 'Yer kodu okunamadı'
            : entry?.status === 'duplicate'
              ? 'Zaten içeride'
              : 'Giriş kaydedildi';
          return (
            <View key={kind} style={s.column}>
              <View style={s.titleRow}>
                <Text style={[s.number, index === 1 && { color: '#285FAF', backgroundColor: '#DFEBFF' }]}>
                  {index + 1}
                </Text>
                <Text style={s.title}>{name} fotoğrafı</Text>
              </View>
              <Tap
                accessibilityRole="button"
                accessibilityLabel={item?.image ? name + ' fotoğrafını büyüt' : name + ' fotoğrafını seç'}
                style={[
                  s.frame,
                  index === 1 && { backgroundColor: '#EFF5FF' },
                  !!item?.image && { backgroundColor: colors.text },
                ]}
                disabled={!!busy}
                onPress={() => (item?.image ? setPreview(item.image) : pick(kind, false))}
              >
                {item?.image ? (
                  <Image
                    style={s.image}
                    resizeMode="contain"
                    source={{ uri: 'data:image/jpeg;base64,' + item.image }}
                  />
                ) : (
                  <View style={{ alignItems: 'center', width: '100%' }}>
                    <View style={{ height: 70, width: '100%' }}>
                      <PhotoGuide park={index === 1} />
                    </View>
                    <Text style={s.placeholder}>{index ? 'Araç ve yer kodu' : 'Girişteki araç'}</Text>
                  </View>
                )}
              </Tap>
              <Tap
                accessibilityRole="button"
                disabled={!!busy}
                accessibilityLabel={name + ' fotoğrafı yükle'}
                onPress={() => pick(kind, false)}
                style={[s.upload, !!busy && { opacity: 0.6 }]}
              >
                <Icon name="upload" color="white" size={17} />
                <Text style={[s.button, { flexShrink: 1 }]}>
                  {busy === kind ? 'Okunuyor…' : item ? 'Değiştir' : 'Yükle'}
                </Text>
              </Tap>
              {Platform.OS !== 'web' && (
                <Tap
                  disabled={!!busy}
                  accessibilityRole="button"
                  accessibilityLabel={name + ' fotoğrafı çek'}
                  onPress={() => pick(kind, true)}
                  style={s.camera}
                >
                  <Icon name="camera" size={17} />
                  <Text style={s.link}>Fotoğraf çek</Text>
                </Tap>
              )}
              {item && (
                <View style={s.receipt}>
                  <Text style={s.plate}>{label || 'Plaka okunamadı'}</Text>
                  <Text style={s.meta}>
                    {label
                      ? status
                      : index && parking?.bays?.length
                        ? status
                        : 'Daha net bir fotoğraf deneyin'}
                  </Text>
                  <Text style={s.meta}>
                    {formatTime(item.at)} · {item.ms} ms
                  </Text>
                  {!index && label ? (
                    <Text style={s.meta}>{entry?.registered ? 'Kayıtlı müşteri' : 'Misafir araç'}</Text>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
      {!!entry?.plate && (
        <Tap style={s.follow} onPress={() => onManual(entry.plate ?? '')}>
          <Icon name="car" />
          <Text style={[s.link, { flex: 1, textAlign: 'left' }]}>{entry.plate} · İşlemler</Text>
          <Icon name="arrow" />
        </Tap>
      )}
      {!!error && <Text style={s.error}>{error}</Text>}
      {!!mismatch && (
        <Text style={s.error}>Plakalar farklı. Devam etmeden önce araç kayıtlarını kontrol edin.</Text>
      )}
      {parking && (
        <ParkingResult key={parking.id} item={parking} freeSpaces={freeSpaces} onChanged={onChanged} />
      )}
      {(entry || parking) && (
        <Tap
          accessibilityRole="button"
          disabled={!!busy}
          style={s.camera}
          onPress={() => {
            setEntry(null);
            setParking(null);
            setError('');
          }}
        >
          <Text style={s.link}>Fotoğrafları temizle</Text>
        </Tap>
      )}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview('')}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Önizlemeyi kapat"
          style={s.overlay}
          onPress={() => setPreview('')}
        >
          {!!preview && (
            <Image
              style={s.large}
              resizeMode="contain"
              source={{ uri: 'data:image/jpeg;base64,' + preview }}
            />
          )}
          <Text style={s.button}>Önizlemeyi kapat</Text>
        </Tap>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  column: {
    flex: 1,
    minWidth: 0,
    backgroundColor: 'white',
    padding: 10,
    borderRadius: 19,
    borderColor: colors.line,
    borderWidth: 1,
  },
  titleRow: { flexDirection: 'row', gap: 5, alignItems: 'center', minHeight: 37, marginBottom: 5 },
  title: { flexShrink: 1, fontSize: 14, letterSpacing: -0.35, fontWeight: '700', color: colors.text },
  number: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.greenDark,
    width: 22,
    lineHeight: 22,
    textAlign: 'center',
    borderRadius: 11,
    backgroundColor: colors.greenSoft,
    overflow: 'hidden',
  },
  frame: {
    height: 111,
    width: '100%',
    borderRadius: 11,
    backgroundColor: '#EAF9F6',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  placeholder: {
    color: colors.muted,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    paddingBottom: 6,
  },
  image: { width: '100%', height: '100%' },
  follow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    backgroundColor: colors.greenSoft,
    marginTop: 10,
    borderRadius: 14,
  },
  upload: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
    minHeight: 44,
    padding: 6,
    justifyContent: 'center',
    backgroundColor: colors.greenDark,
    borderRadius: 10,
  },
  button: { textAlign: 'center', color: 'white', fontWeight: '700' },
  camera: { minHeight: 44, gap: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  link: { fontSize: 13, color: colors.greenDark, fontWeight: '700', textAlign: 'center' },
  receipt: { marginTop: 8, gap: 3 },
  plate: { fontSize: 16, fontWeight: '800', color: colors.text },
  meta: { color: colors.muted, fontSize: 13 },
  error: { color: '#A53118', marginTop: 10, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: '#09150FEE', alignItems: 'center', justifyContent: 'center' },
  large: { width: '100%', height: '80%' },
});
