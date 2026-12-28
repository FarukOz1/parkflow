import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { colors } from '../theme';
import { levelName } from '../format';
import { Icon, Tap } from './Design';
import { c, Notice, Section } from './Customer';

/** @typedef {{id:string,name:string,totalSpaces:number,freeSpaces:number}} Level */
/** @param {{openMap:(id:string)=>void,expanded?:boolean}} props */
export default function Capacity({ openMap, expanded = false }) {
  const { data, error, refresh } = usePolling(api.levels);
  const levels = /** @type {Level[]|null} */ (data);
  const free = levels?.reduce((sum, l) => sum + l.freeSpaces, 0) ?? 0;
  const total = levels?.reduce((sum, l) => sum + l.totalSpaces, 0) ?? 0;
  const ratio = total ? free / total : 0;
  const color = !free ? colors.red : ratio < 0.15 ? colors.amber : colors.green;
  return (
    <View style={c.panel}>
      <Section
        glyph="grid"
        title="Boş yerler"
        extra={!!total && !error && <Text style={s.live}>Canlı</Text>}
      />
      {error ? (
        <Notice text="Doluluk bilgisi alınamadı." retry={refresh} />
      ) : !total ? (
        <Notice text={levels ? 'Kayıtlı park yeri yok.' : 'Kapasite yükleniyor…'} />
      ) : (
        <View style={[s.summary, expanded && s.expanded]}>
          <View style={s.ring} accessible accessibilityLabel={total + ' yerden ' + free + ' tanesi boş'}>
            <Svg width={104} height={104} viewBox="0 0 104 104">
              <Circle cx={52} cy={52} r={46} fill="none" stroke="#E8EFF4" strokeWidth={9} />
              {free > 0 && (
                <Circle
                  cx={52}
                  cy={52}
                  r={46}
                  fill="none"
                  stroke={color}
                  strokeWidth={9}
                  strokeLinecap="round"
                  transform="rotate(-90 52 52)"
                  strokeDasharray={[ratio * 92 * Math.PI, 92 * Math.PI]}
                />
              )}
            </Svg>
            <View style={s.center}>
              <Text style={[s.number, { color }]}>{free}</Text>
              <Text style={s.total}>/ {total} yer</Text>
            </View>
          </View>
          <View style={expanded ? s.floors : s.levels}>
            {levels?.map((l) => (
              <Tap
                key={l.id}
                style={s.floor}
                onPress={() => openMap(l.id)}
                accessibilityLabel={levelName(l.name) + ', ' + l.freeSpaces + ' boş yer, kat planını aç'}
              >
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={c.line}>
                    <Text style={[c.strong, { flex: 1 }]}>{levelName(l.name)}</Text>
                    <Text style={[c.action, !l.freeSpaces && { color: colors.red }]}>
                      {l.freeSpaces ? l.freeSpaces + ' boş' : 'Dolu'}
                    </Text>
                  </View>
                  <View style={s.track}>
                    <View
                      style={[
                        s.fill,
                        { width: `${l.totalSpaces ? (100 * l.freeSpaces) / l.totalSpaces : 0}%` },
                      ]}
                    />
                  </View>
                  {expanded && (
                    <Text style={c.muted}>
                      {l.totalSpaces - l.freeSpaces} dolu · {l.totalSpaces} toplam
                    </Text>
                  )}
                </View>
                <Icon name="arrow" size={16} color={colors.muted} />
              </Tap>
            ))}
          </View>
        </View>
      )}
      <Tap style={s.map} onPress={() => openMap('')}>
        <Icon name="map" size={19} />
        <Text style={c.action}>3D kat planını aç</Text>
      </Tap>
    </View>
  );
}
const s = StyleSheet.create({
  live: {
    backgroundColor: '#E0F8F0',
    fontSize: 12,
    fontWeight: '700',
    color: colors.greenDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  summary: {
    flexDirection: 'row',
    gap: 17,
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  expanded: { flexDirection: 'column' },
  ring: { width: 104, height: 104 },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    fontSize: 31,
    lineHeight: 35,
    fontWeight: '800',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  total: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  levels: { flexGrow: 1, flexBasis: 140, gap: 5 },
  floors: { width: '100%', gap: 12 },
  floor: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 7 },
  track: { height: 6, borderRadius: 4, backgroundColor: '#E8EFF4', overflow: 'hidden' },
  fill: { height: 6, backgroundColor: '#0A9383', borderRadius: 4 },
  map: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    borderRadius: 13,
    backgroundColor: colors.greenSoft,
    minHeight: 49,
  },
});
