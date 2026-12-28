import ParkingScene from './ParkingScene';
import { currentSite } from '../api/client';
import { formatMoney, formatDuration, formatTime } from '../format';
import { Tap } from '../components/Design';
// Operator map: every space with the plate of the car in it (from the space
// cameras, the time-based matcher or a manual assignment). Tap a space to use
// it in the manual control card.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, Button } from './ui';
import { colors, radius, space } from '../theme';

const HOW = { plate: 'kamera', manual: 'manuel', time: 'tahmin', driver: 'müşteri' };

/** @typedef {{id:string,code:string,status:string,plate?:string,zone:string,sessionId?:number,matchedBy?:keyof typeof HOW}} LotBay */
/** @param {{map:{id:string,freeSpaces:number,spaces:LotBay[]}[]|null, selected:string,onPick:(bay:LotBay)=>void, visits:{id:number,entryTime:string,durationMinutes:number|null,estimatedFee:number|null,paymentStatus:string}[]|null}} props */
export default function LotMapCard({ map, onPick, selected, visits }) {
  const [levelId, setLevelId] = useState('');
  const [focus, setFocus] = useState('');
  if (!map?.length) return null;
  const level = map.find((l) => l.id === levelId) ?? map[0];
  const bay = level.spaces.find((b) => b.id === focus);
  const visit = bay?.sessionId ? visits?.find((v) => v.id === bay.sessionId) : null;
  const minutes = visit?.durationMinutes;
  return (
    <Card style={{ paddingHorizontal: 12 }}>
      <View style={styles.header}>
        <Text style={styles.title}>Kat seçimi</Text>
        <View style={styles.chips}>
          {map.map((l) => (
            <Tap
              key={l.id}
              onPress={() => setLevelId(l.id)}
              style={[styles.chip, l.id === level.id && styles.chipOn]}
            >
              <Text style={[styles.chipText, l.id === level.id && { color: '#fff' }]}>
                {l.id} · {l.freeSpaces} boş
              </Text>
            </Tap>
          ))}
        </View>
      </View>
      <ParkingScene
        language="tr"
        level={level}
        lift={currentSite().lift ?? 'east'}
        selected={bay?.id}
        onPick={setFocus}
      >
        {['A', 'B'].map((zone) => (
          <View key={zone} style={styles.grid}>
            {level.spaces
              .filter((s) => s.zone === zone)
              .map((s) => (
                <Tap
                  key={s.id}
                  onPress={() => onPick?.(s)}
                  style={[
                    styles.slot,
                    s.status === 'free' ? styles.free : s.plate ? styles.linked : styles.occupied,
                    selected === s.id && styles.selected,
                  ]}
                >
                  <Text style={styles.code}>{s.code}</Text>
                  <Text style={styles.plate}>{s.status === 'free' ? 'boş' : (s.plate ?? 'dolu')}</Text>
                  {s.matchedBy ? <Text style={styles.how}>{HOW[s.matchedBy] ?? s.matchedBy}</Text> : null}
                </Tap>
              ))}
          </View>
        ))}
      </ParkingScene>
      {bay ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          <Text style={styles.title}>
            {bay.id} · {bay.plate ?? (bay.status === 'free' ? 'Boş' : 'Dolu')}
          </Text>
          {visit && (
            <Text style={styles.detail}>
              Giriş {formatTime(visit.entryTime)}
              {minutes != null ? ' · ' + formatDuration(minutes) : ''}
              {visit.estimatedFee != null
                ? ' · ' +
                  (visit.paymentStatus === 'paid' ? 'Ödendi ' : 'Tahm. ') +
                  formatMoney(visit.estimatedFee, 'TRY')
                : ''}
            </Text>
          )}
          <Button kind="secondary" icon="sliders" label="Giriş-çıkış işlemleri" onPress={() => onPick(bay)} />
        </View>
      ) : (
        <Text style={styles.legend}>İncelemek için bir park yeri seçin.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space(2),
    marginBottom: space(3),
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  chips: { flexDirection: 'row', gap: space(1.5) },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: space(1.5),
    paddingHorizontal: space(3),
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  chipOn: { backgroundColor: colors.green },
  chipText: { fontWeight: '600', color: colors.text, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5), marginBottom: space(2) },
  slot: {
    flexBasis: '29%',
    flexGrow: 1,
    minHeight: 66,
    borderRadius: radius.sm,
    paddingVertical: space(1.5),
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  free: { backgroundColor: colors.greenSoft, borderWidth: 1.5, borderColor: colors.green },
  occupied: { backgroundColor: colors.occupied },
  linked: { backgroundColor: '#DCE8FF' },
  selected: { borderWidth: 2.5, borderColor: colors.text },
  code: { fontWeight: '800', color: colors.text },
  plate: { textAlign: 'center', fontSize: 12, fontWeight: '700', color: colors.text },
  how: { fontSize: 9.5, color: colors.muted },
  detail: { fontSize: 14, color: colors.text },
  legend: { color: colors.muted, fontSize: 12, marginTop: space(1) },
});
