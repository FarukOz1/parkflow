import ParkingScene from '../components/ParkingScene';
import { Tap, Icon } from '../components/Design';
import { useEffect, useState } from 'react';
import { useWindowDimensions, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { colors } from '../theme';

/** @typedef {{id:string,code:string,status:string,kind:string,zone:string,column:number|null}} Bay */
/** @typedef {{id:string,spaces:Bay[],free:number,depth:number}} Floor */
/** @typedef {{levels:Floor[],ramp:string,lift:string,start:string,updatedAt:string,rerouted:boolean,
 * route:null|{id:string,level:string,code:string,column:number,distance:number,walk:number,from:string,side:string,steps:string[]}}} Plan */

/** @param {{params?:{levelId?:string,mode?:string},user?:unknown,go?:unknown,onSignOut?:unknown}} props */
export default function MapScreen({ params }) {
  const { data } = usePolling(api.activeSession);
  const active = /** @type {{session?:{space?:{id:string}}}|null} */ (data);
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <LiveMap
        key={(params?.mode ?? '') + (params?.levelId ?? '')}
        startDriving={params?.mode === 'drive'}
        initial={params?.levelId}
        mine={active?.session?.space?.id}
      />
    </ScrollView>
  );
}

/** @param {{initial?:string,mine?:string,startDriving?:boolean}} props */
export function LiveMap({ initial = '', mine = '', startDriving = false }) {
  const wide = useWindowDimensions().width >= 960;
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState('standard');
  const [drive, setDrive] = useState(startDriving);
  const walking = !!mine && !drive;
  const [notice, setNotice] = useState('');
  const [floor, setFloor] = useState(initial);
  const [entrance, setEntrance] = useState('west');
  const [preference, setPreference] = useState('nearest');
  const [target, setTarget] = useState('');
  const [snapshot, setPlan] = useState(/** @type {{query:string,plan:Plan}|null} */ (null));
  const [offline, setOffline] = useState(false);
  const query = walking
    ? 'mode=walk&target=' + encodeURIComponent(mine)
    : 'kind=' +
      kind +
      '&entrance=' +
      entrance +
      '&preference=' +
      preference +
      '&floor=' +
      encodeURIComponent(floor) +
      '&target=' +
      encodeURIComponent(target);

  useEffect(() => {
    let active = true;
    let timer = setTimeout(refresh, 0);

    async function refresh() {
      const timeout = setTimeout(() => {
        if (active) setOffline(true);
      }, 5000);
      try {
        const next = await api.guidance(query);
        if (active) {
          setPlan({ query, plan: next });
          setOffline(false);
        }
      } catch {
        if (active) setOffline(true);
      } finally {
        clearTimeout(timeout);
        if (active) timer = setTimeout(refresh, 2000);
      }
    }
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  // Keep the renderer mounted between route requests to preserve its camera.
  const plan = snapshot?.plan;
  const updating = snapshot?.query !== query;
  const route = updating ? null : plan?.route;
  const level =
    plan?.levels.find((l) =>
      walking ? l.spaces.some((b) => b.id === mine) : l.id === (floor || plan?.route?.level),
    ) ?? plan?.levels[0];
  /** @param {string} id */
  function pick(id) {
    if (walking) return;
    const bay = level?.spaces.find((b) => b.id === id);
    if (bay?.kind && bay.status === 'free') setKind(bay.kind);
    setNotice(bay?.status === 'free' ? '' : (bay?.code ?? 'Space') + ' dolu. Yeşil bir yer seçin.');
    if (bay?.status === 'free') setTarget(target === id ? '' : id);
  }
  const directions = [];
  if (route && plan && level) {
    const direction = route.from === 'west' ? 'batı' : 'doğu';
    const side = route.side === 'left' ? 'solda' : 'sağda';
    if (walking) {
      directions.push(route.level + ' katında ' + direction + ' asansöründen çıkın.');
      directions.push('Koridorda ' + route.walk + ' m yürüyün. ' + route.code + ' ' + side + '.');
    } else {
      const cross = level.depth > 0 && plan.start !== plan.ramp;
      if (cross) directions.push('İlk koridorda 21 m ilerleyip ' + direction + ' rampasına ulaşın.');
      if (level.depth) directions.push('Rampadan ' + route.level + ' katına geçin.');
      const aisle = (direction === 'batı' ? route.column : 7 - route.column) * 3;
      directions.push('Koridorda ' + aisle + ' m ilerleyin. ' + route.code + ' ' + side + '.');
    }
  }
  return (
    <View style={s.wrap}>
      <Text style={s.title}>{walking ? 'Yürüyüş rotası' : '3D park rehberi'}</Text>
      {offline ? (
        <Text style={s.warning}>Canlı veri alınamıyor. Yeniden bağlanılıyor…</Text>
      ) : !level || !plan ? (
        <Text style={s.note}>Harita güncelleniyor…</Text>
      ) : (
        <>
          <Text style={s.note}>Güncelleme {new Date(plan.updatedAt).toLocaleTimeString()} · Demo planı</Text>
          <View style={wide ? s.columns : s.stack}>
            <View style={wide ? s.sidebar : s.stack}>
              {!!mine && (
                <View style={s.row}>
                  <Choice
                    label="Aracıma git"
                    active={walking}
                    onPress={() => {
                      setDrive(false);
                      setNotice('');
                    }}
                  />
                  <Choice label="Yer bul" active={!walking} onPress={() => setDrive(true)} />
                </View>
              )}
              {!walking && (
                <>
                  {!wide && (
                    <Tap
                      accessibilityState={{ expanded }}
                      style={s.options}
                      onPress={() => setExpanded(!expanded)}
                    >
                      <Icon name="sliders" size={18} />
                      <Text style={s.optionTitle}>Rota seçenekleri</Text>
                      <Text style={s.note}>
                        {entrance === 'west' ? 'Batı' : 'Doğu'} ·{' '}
                        {kind === 'standard'
                          ? preference === 'lift'
                            ? 'Asansör'
                            : 'En yakın'
                          : kind === 'ev'
                            ? 'EV'
                            : 'Erişilebilir'}{' '}
                        {expanded ? ' −' : ' +'}
                      </Text>
                    </Tap>
                  )}
                  {(wide || expanded) && (
                    <>
                      <View style={s.row}>
                        <Choice
                          label="Batı girişi"
                          active={entrance === 'west'}
                          onPress={() => setEntrance('west')}
                        />
                        <Choice
                          label="Doğu girişi"
                          active={entrance === 'east'}
                          onPress={() => setEntrance('east')}
                        />
                      </View>
                      <View style={s.row}>
                        <Choice
                          label="En kısa sürüş"
                          active={preference === 'nearest'}
                          onPress={() => {
                            setTarget('');
                            setNotice('');
                            setPreference('nearest');
                          }}
                        />
                        <Choice
                          label="Asansöre yakın"
                          active={preference === 'lift'}
                          onPress={() => {
                            setTarget('');
                            setNotice('');
                            setPreference('lift');
                          }}
                        />
                      </View>
                      <View style={s.row}>
                        {['standard', 'ev', 'accessible'].map((type) => (
                          <Choice
                            key={type}
                            label={type === 'ev' ? 'Şarj' : type === 'standard' ? 'Standart' : 'Erişilebilir'}
                            active={kind === type}
                            onPress={() => {
                              setExpanded(false);
                              setKind(type);
                              setTarget('');
                              setNotice('');
                              setFloor('');
                            }}
                          />
                        ))}
                      </View>
                    </>
                  )}
                  <View style={s.row}>
                    <Choice
                      label="Tüm katlar"
                      active={!floor}
                      onPress={() => {
                        setNotice('');
                        setFloor('');
                        setTarget('');
                      }}
                    />
                    {plan.levels.map((l) => (
                      <Choice
                        key={l.id}
                        label={l.id + ' · ' + l.free + ' boş'}
                        active={floor === l.id}
                        onPress={() => {
                          setNotice('');
                          setExpanded(false);
                          setFloor(l.id);
                          setTarget('');
                        }}
                      />
                    ))}
                  </View>
                </>
              )}
              {!updating && !!route && plan.rerouted && (
                <Text style={s.warning}>Seçilen yer uygun değil. En uygun alternatif gösteriliyor.</Text>
              )}
              {updating ? (
                <Text style={s.note}>Rota güncelleniyor…</Text>
              ) : route ? (
                <View style={s.route}>
                  <Text style={s.destination}>
                    {route.level} · Yer {route.code}
                    {!walking && kind !== 'standard' ? (kind === 'ev' ? ' · EV' : ' · Erişilebilir') : ''}
                  </Text>
                  <Text style={s.metric}>
                    {walking
                      ? route.walk + ' m asansörden yürüyüş'
                      : route.distance + ' m sürüş · ' + route.walk + ' m asansöre yürüyüş'}
                  </Text>
                  {directions.map((step) => (
                    <Text key={step} style={s.step}>
                      {step}
                    </Text>
                  ))}
                </View>
              ) : (
                <Text style={s.warning}>
                  {walking
                    ? 'Park yeriniz artık haritada görünmüyor.'
                    : floor
                      ? 'Bu katta uygun yer yok. Tüm katları deneyin.'
                      : 'Uygun yer yok. Başka bir park türü deneyin.'}
                </Text>
              )}
              {!walking && !!notice && <Text style={s.warning}>{notice}</Text>}
            </View>
            <View style={wide ? s.main : s.stack}>
              <ParkingScene
                language="tr"
                level={level}
                lift={plan.lift}
                selected={route?.id}
                from={route?.from}
                transfer={!walking && level.depth > 0}
                walk={walking}
                onPick={pick}
              >
                <View style={s.map}>
                  <View style={s.ends}>
                    {['west', 'east'].map((end) => (
                      <Text key={end} style={s.note}>
                        {end === 'west' ? 'Batı' : 'Doğu'} · {end === plan.lift ? 'Asansör' : 'Rampa'}
                      </Text>
                    ))}
                  </View>
                  {['A', 'B'].map((zone) => (
                    <View key={zone}>
                      {zone === 'B' && (
                        <View style={s.lane}>
                          {[1, 2, 3, 4, 5, 6].map((i) => {
                            const east = route?.from === 'east';
                            const onPath = route && (east ? i >= route.column : i <= route.column);
                            return (
                              <Text key={i} style={[s.arrow, onPath && s.highlight]}>
                                {i === route?.column
                                  ? route.code.startsWith('A')
                                    ? '↑'
                                    : '↓'
                                  : onPath
                                    ? east
                                      ? '←'
                                      : '→'
                                    : '·'}
                              </Text>
                            );
                          })}
                        </View>
                      )}
                      <View style={s.slots}>
                        {[1, 2, 3, 4, 5, 6].map((i) => {
                          const bay = level.spaces.find((b) => b.zone === zone && b.column === i);
                          if (!bay) return <View key={i} style={{ flex: 1 }} />;
                          const free = bay.status === 'free';
                          const chosen = bay.id === route?.id;
                          const own = bay.id === mine;
                          return (
                            <Tap
                              key={i}
                              disabled={!free || walking}
                              onPress={() => pick(bay.id)}
                              accessibilityRole="button"
                              accessibilityLabel={bay.code + (free ? ' boş' : ' dolu')}
                              style={[s.bay, free && s.free, chosen && s.chosen, own && s.mine]}
                            >
                              <Text style={[s.code, (chosen || own) && s.white]}>{bay.code}</Text>
                              <Text style={[s.status, (chosen || own) && s.white]}>
                                {own
                                  ? 'Aracım'
                                  : chosen
                                    ? 'Hedef'
                                    : !free
                                      ? 'Dolu'
                                      : bay.kind === 'ev'
                                        ? 'EV'
                                        : bay.kind === 'accessible'
                                          ? '♿'
                                          : 'Boş'}
                              </Text>
                            </Tap>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                  {level.spaces
                    .filter((b) => !b.column)
                    .map((b) => (
                      <Text key={b.id} style={s.note}>
                        {b.code} · {b.status} · Rota bulunamadı
                      </Text>
                    ))}
                </View>
              </ParkingScene>
              {!walking && (
                <Text style={s.note}>
                  Rotayı değiştirmek için boş bir yer seçin. Seçim rezervasyon oluşturmaz.
                </Text>
              )}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

/** @param {{label:string,active:boolean,onPress:()=>void}} props */
function Choice({ label, active, onPress }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[s.choice, active && s.chosen]}
    >
      <Text style={[s.label, active && s.white]}>{label}</Text>
    </Tap>
  );
}

const s = StyleSheet.create({
  options: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    gap: 8,
  },
  optionTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  columns: { flexDirection: 'row', gap: 20 },
  sidebar: { width: 312, gap: 10, paddingTop: 8 },
  stack: { gap: 10 },
  main: { flex: 1, minWidth: 0 },
  wrap: { width: '100%', maxWidth: 1220, alignSelf: 'center', gap: 10, paddingBottom: 24 },
  title: { fontWeight: '800', fontSize: 21, color: colors.text },

  row: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  choice: {
    flexGrow: 1,
    backgroundColor: 'white',
    paddingHorizontal: 9,
    minHeight: 42,
    justifyContent: 'center',
    borderRadius: 12,
  },
  label: { fontWeight: '600', fontSize: 13, textAlign: 'center', color: colors.text },
  note: { color: colors.muted, fontSize: 13 },
  warning: { color: '#884400', padding: 10, backgroundColor: colors.amberSoft },
  route: { backgroundColor: colors.text, padding: 16, borderRadius: 16, gap: 5 },
  destination: { color: 'white', fontSize: 23, fontWeight: '800' },
  metric: { color: colors.mint, fontWeight: '700' },
  step: { color: 'white', lineHeight: 20 },
  map: { backgroundColor: 'white', borderRadius: 16, padding: 12, gap: 10 },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  lane: { flexDirection: 'row', backgroundColor: colors.bg, marginVertical: 4, borderRadius: 6 },
  arrow: { flex: 1, textAlign: 'center', fontSize: 22, lineHeight: 36, color: '#809489' },
  highlight: { color: colors.greenDark, fontWeight: '900', backgroundColor: colors.greenSoft },
  slots: { flexDirection: 'row', gap: 3 },
  bay: {
    flex: 1,
    minHeight: 62,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 7,
    backgroundColor: colors.line,
  },
  free: { backgroundColor: colors.greenSoft },
  chosen: { backgroundColor: colors.greenDark },
  mine: { backgroundColor: '#2254A1' },
  code: { color: colors.text, fontWeight: '800' },
  status: { fontSize: 11, color: colors.muted },
  white: { color: 'white' },
});
