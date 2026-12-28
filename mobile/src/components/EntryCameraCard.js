import { Tap, Icon } from './Design';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { colors, radius, space } from '../theme';

const STATUS = {
  entered: { label: 'Giriş yapıldı', color: colors.green, bg: colors.greenSoft },
  duplicate: { label: 'Zaten içeride', color: colors.amber, bg: colors.amberSoft },
  unreadable: { label: 'Plaka okunamadı', color: colors.red, bg: '#FEE2E2' },
};

/** @param {number|string} iso */
const timeWithSeconds = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function EntryCameraCard() {
  const { data: feed } = usePolling(api.operator.gate, 2000);
  const [selected, setSelected] = useState(/** @type {number|null} */ (null));

  const items =
    /** @type {{id:number,image?:string,plate?:string,status:keyof typeof STATUS,at:string|number,ms?:number,source:string,registered:boolean}[]} */ (
      feed ?? []
    );
  const current = items.find((i) => i.id === selected) ?? items[0];
  // a giriş kamerası running in live mode (entry_camera.py --camera) streams a preview
  const { data: live } = usePolling(api.operator.gateLive, 700);
  const showLive = live?.image && selected == null;

  // wide screens (laptop/projector): photo on the left, details on the right
  const [width, setWidth] = useState(0);
  const wide = width >= 720;
  const photo = showLive ? live.image : current?.image;

  return (
    <Card>
      <View style={styles.header}>
        <Text style={styles.title}>Giriş kamerası</Text>
        <View style={styles.live}>
          <View style={[styles.liveDot, !live && { backgroundColor: colors.muted }]} />
          <Text style={[styles.liveText, !live && { color: colors.muted }]}>{live ? 'CANLI' : 'KAPALI'}</Text>
        </View>
      </View>

      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={wide ? styles.row : null}>
        <View style={[styles.frame, wide ? styles.frameWide : styles.frameNarrow]}>
          {photo ? (
            <Image
              source={{ uri: `data:image/jpeg;base64,${photo}` }}
              style={styles.photo}
              resizeMode="contain"
            />
          ) : (
            <View style={{ alignItems: 'center', gap: 12 }}>
              <Icon name="camera" color={colors.mint} size={39} />
              <Text style={styles.noImage}>
                {current ? 'Kameradan görüntü gelmedi' : 'İlk araç bekleniyor…'}
              </Text>
            </View>
          )}
        </View>

        <View style={wide ? styles.side : { marginTop: space(3) }}>
          {current ? (
            <>
              <Text style={styles.lastLabel}>{showLive ? 'Girişteki son araç' : 'Araç'}</Text>
              <View style={styles.result}>
                <Text style={styles.plate}>{current.plate ?? '— — —'}</Text>
                <Badge {...STATUS[current.status]} />
              </View>
              <Text style={styles.meta}>
                {timeWithSeconds(current.at)}
                {current.ms ? ` · okuma süresi ${current.ms} ms` : ''}
                {' · '}
                {current.source === 'upload'
                  ? 'yüklenen fotoğraf'
                  : current.source === 'manual'
                    ? 'manuel giriş'
                    : 'giriş kamerası'}
                {current.plate ? ` · ${current.registered ? 'kayıtlı sürücü' : 'misafir araç'}` : ''}
              </Text>
            </>
          ) : (
            <Text style={styles.meta}>Henüz araç yok.</Text>
          )}

          {items.length > 1 && (
            <View style={styles.thumbs}>
              {items.map((i) => (
                <Tap
                  key={i.id}
                  onPress={() => setSelected(selected === i.id ? null : i.id)}
                  style={[styles.thumb, i.id === current?.id && selected != null && styles.thumbOn]}
                >
                  {i.image ? (
                    <Image
                      source={{ uri: `data:image/jpeg;base64,${i.image}` }}
                      style={styles.thumbImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.thumbImg, { backgroundColor: colors.line }]} />
                  )}
                  <Text style={styles.thumbText} numberOfLines={1}>
                    {i.plate ?? '?'}
                  </Text>
                </Tap>
              ))}
            </View>
          )}

          <Text style={styles.note}>Son 8 fotoğraf yalnızca bellekte tutulur.</Text>
        </View>
      </View>
    </Card>
  );
}

/** @param {{label:string,color:string,bg:string}} props */
function Badge({ label, color, bg }) {
  return <Text style={[styles.badge, { color, backgroundColor: bg }]}>{label}</Text>;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: space(3),
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green },
  liveText: { fontSize: 12, fontWeight: '700', color: colors.greenDark },
  frame: {
    backgroundColor: colors.text,
    borderRadius: radius.md,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  frameWide: { width: 340, aspectRatio: 4 / 3 },
  frameNarrow: { width: '100%', aspectRatio: 16 / 9 },
  row: { flexDirection: 'row', gap: space(5), alignItems: 'flex-start' },
  side: { flex: 1, minWidth: 0 },
  photo: { width: '100%', height: '100%' },
  noImage: { color: '#9CA3AF', textAlign: 'center' },
  lastLabel: { color: colors.muted, fontWeight: '600' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: space(1),
    gap: space(2),
  },
  plate: { fontSize: 24, fontWeight: '800', letterSpacing: 1, color: colors.text, flexShrink: 1 },
  badge: {
    fontWeight: '700',
    fontSize: 12,
    paddingHorizontal: space(2.5),
    paddingVertical: space(1),
    borderRadius: 999,
    overflow: 'hidden',
  },
  meta: { color: colors.muted, marginTop: space(1) },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) },
  thumb: {
    width: 85,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  thumbOn: { borderColor: colors.green },
  thumbImg: { width: '100%', height: 36 },
  thumbText: { fontSize: 10, fontWeight: '600', color: colors.text, textAlign: 'center', paddingVertical: 2 },
  note: { color: colors.muted, fontSize: 12, marginTop: space(3) },
});
