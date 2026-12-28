import { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { BASE_URL } from '../api/client';
import { colors } from '../theme';
import Viewport from './SceneViewport';
import { Tap } from './Design';

/** @typedef {{id:string,code:string,status:string,kind?:string}} SceneBay */
/** @param {{language?:string,level:{id:string,spaces:SceneBay[]},lift:string,selected?:string,from?:string,walk?:boolean,transfer?:boolean,onPick:(id:string)=>void,children:import('react').ReactNode}} props */
export default function ParkingScene({
  language,
  level,
  lift,
  selected,
  from,
  walk,
  transfer,
  onPick,
  children,
}) {
  const [flat, setFlat] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const mapped = level.spaces.filter((b) => /^[AB][1-6]$/.test(b.code));
  const available = mapped.length > 0 && !failed;
  const show = available && !flat;
  useEffect(() => {
    if (!show || ready) return;
    const timer = setTimeout(() => setFailed(true), 12000);
    return () => clearTimeout(timer);
  }, [show, ready]);
  const packet = JSON.stringify({
    source: 'parkflow-plan',
    floor: level.id,
    lift,
    selected,
    from,
    walk,
    transfer,
    bays: mapped.map(({ id, code, status, kind }) => ({ id, code, status, kind })),
  });
  /** @param {string} raw */
  function message(raw) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (data?.source !== 'parkflow-scene') return;
    if (data.type === 'ready') setReady(true);
    if (data.type === 'unavailable') setFailed(true);
    if (data.type === 'pick' && mapped.some((b) => b.id === data.id)) onPick(data.id);
  }
  return (
    <View style={s.panel}>
      <View style={s.row}>
        <Text style={s.title}>
          {level.id} · {level.spaces.filter((b) => b.status === 'free').length} boş
        </Text>
        {available && (
          <Tap
            style={s.toggle}
            onPress={() => {
              setReady(false);
              setFlat(!flat);
            }}
          >
            <Text style={s.action}>{flat ? '3D görünüm' : '2D plan'}</Text>
          </Tap>
        )}
      </View>
      {failed && <Text style={s.hint}>3D görünüm açılamadı. 2D plan gösteriliyor.</Text>}
      {show ? (
        <View>
          <View style={s.frame}>
            <Viewport
              url={
                BASE_URL.replace(/\/api\/?$/, '') +
                (language === 'tr' ? '/parking3d/?lang=tr' : '/parking3d/')
              }
              packet={packet}
              onMessage={message}
            />
          </View>
          <Text style={s.hint}>
            Döndürmek için sürükleyin · Yeşil yerler boş{selected ? ' · Mavi yer seçili' : ''}
          </Text>
          {level.spaces
            .filter((b) => !mapped.includes(b))
            .map((b) => (
              <Text key={b.id} style={s.hint}>
                {b.code} · {b.status} · Not mapped
              </Text>
            ))}
        </View>
      ) : (
        children
      )}
    </View>
  );
}
const s = StyleSheet.create({
  panel: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  toggle: {
    backgroundColor: colors.greenSoft,
    minHeight: 42,
    paddingHorizontal: 15,
    borderRadius: 12,
    justifyContent: 'center',
  },
  action: { fontWeight: '700', color: colors.greenDark },
  hint: { color: colors.muted, fontSize: 13, marginVertical: 6 },
  frame: {
    width: '100%',
    aspectRatio: 1.42,
    minHeight: 280,
    maxHeight: 580,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.bg,
  },
});
