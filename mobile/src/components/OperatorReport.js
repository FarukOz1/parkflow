import { useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Icon, Tap, Reveal } from './Design';
import { Notice } from './Customer';
import { Card } from './ui';
import { colors } from '../theme';
import { formatDuration, formatMoney } from '../format';

export default function OperatorReport() {
  const [days, setDays] = useState(1);
  return (
    <>
      <View style={s.periods}>
        {[1, 7, 30].map((n) => (
          <Tap
            key={n}
            onPress={() => setDays(n)}
            accessibilityState={{ selected: n === days }}
            style={[s.period, n === days && { backgroundColor: colors.green }]}
          >
            <Text style={{ fontWeight: '700', color: n === days ? 'white' : colors.text }}>
              {n === 1 ? 'Bugün' : 'Son ' + n + ' gün'}
            </Text>
          </Tap>
        ))}
      </View>
      <Totals key={days} days={days} />
    </>
  );
}

/** @typedef {{at:number,entries:number,exits:number,fees:number,parkedMs:number,stays:number}} Bucket */
/** @param {{days:number}} props */
function Totals({ days }) {
  const { data, error, refresh } = usePolling(() => api.operator.report(days), 15000);
  const report = /** @type {{buckets:Bucket[],cameras:{live:boolean,review:number}[]}|null} */ (data);
  if (error || !report)
    return (
      <Notice text={error ? 'Rapor alınamadı.' : 'Rapor yükleniyor…'} retry={error ? refresh : undefined} />
    );
  const { buckets, cameras } = report;
  const total = buckets.reduce(
    (a, b) => ({
      entries: a.entries + b.entries,
      exits: a.exits + b.exits,
      fees: a.fees + b.fees,
      minutes: a.minutes + b.parkedMs / 60000,
      stays: a.stays + b.stays,
    }),
    { entries: 0, exits: 0, fees: 0, minutes: 0, stays: 0 },
  );
  const peak = buckets.reduce((a, b) => (b.entries > a.entries ? b : a));
  const max = Math.max(1, ...buckets.flatMap((b) => [b.entries, b.exits]));
  const peakLabel = new Date(peak.at).toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
    ...(days === 1 ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long' }),
  });
  return (
    <Reveal>
      <View style={s.hero}>
        <View style={s.line}>
          <Icon name="card" color={colors.mint} />
          <Text style={s.light}>Hesaplanan çıkış ücretleri</Text>
        </View>
        <Text style={s.amount}>{formatMoney(total.fees)}</Text>
        <Text style={s.light}>{total.exits} tamamlanan ziyaret · Tahsilat bilgisi içermez</Text>
      </View>
      <Card>
        <Text style={s.heading}>Araç hareketleri</Text>
        <View style={s.legend}>
          <View style={s.line}>
            <View style={[s.dot, { backgroundColor: colors.green }]} />
            <Text style={s.note}>Giriş</Text>
            <Text style={s.heading}>{total.entries}</Text>
          </View>
          <View style={s.line}>
            <View style={[s.dot, { backgroundColor: '#557CC8' }]} />
            <Text style={s.note}>Çıkış</Text>
            <Text style={s.heading}>{total.exits}</Text>
          </View>
        </View>
        {total.entries + total.exits > 0 ? (
          <>
            <View style={s.chart}>
              {[52, 104].map((y) => (
                <View key={y} style={[s.rule, { bottom: y }]} />
              ))}
              {buckets.map((b) => (
                <View key={b.at} style={s.pair}>
                  <View style={[s.bar, { height: (104 * b.entries) / max }]} />
                  <View style={[s.bar, { height: (104 * b.exits) / max, backgroundColor: '#557CC8' }]} />
                </View>
              ))}
            </View>
            <View style={s.axis}>
              <Text style={s.note}>{days === 1 ? '00.00' : days - 1 + ' gün önce'}</Text>
              {days === 1 && <Text style={s.note}>12.00</Text>}
              <Text style={s.note}>{days === 1 ? '23.00' : 'Bugün'}</Text>
            </View>
          </>
        ) : (
          <Text style={s.empty}>Bu dönemde araç hareketi yok.</Text>
        )}
        {peak.entries > 0 && (
          <Row icon="chart" label="En yoğun giriş" value={peakLabel + ' · ' + peak.entries + ' araç'} />
        )}
        <Row
          icon="car"
          label="Ortalama park süresi"
          value={total.stays ? formatDuration(Math.round(total.minutes / total.stays)) : '—'}
        />
      </Card>
      <Card>
        <Text style={[s.heading, { marginBottom: 14 }]}>Anlık kamera durumu</Text>
        <Row
          icon="camera"
          label="Yayındaki kameralar"
          value={cameras.filter((c) => c.live).length + ' / ' + cameras.length}
        />
        <Row
          icon="search"
          label="Kontrol bekleyen yer"
          value={String(cameras.reduce((a, c) => a + c.review, 0))}
        />
      </Card>
    </Reveal>
  );
}
/** @param {{label:string,value:string,icon:import('react').ComponentProps<typeof Icon>['name']}} props */
function Row({ icon, label, value }) {
  return (
    <View style={s.stat}>
      <Icon name={icon} size={18} />
      <Text style={[s.note, { flex: 1 }]}>{label}</Text>
      <Text style={s.figure}>{value}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: -0.45 },
  note: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  periods: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  period: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'white',
    borderRadius: 13,
  },
  hero: { backgroundColor: colors.text, borderRadius: 20, padding: 20, marginBottom: 16 },
  light: { color: '#D5E6F6', fontSize: 13, flexShrink: 1 },
  amount: {
    fontSize: 33,
    lineHeight: 47,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
    fontWeight: '800',
    color: colors.mint,
    marginVertical: 5,
  },
  legend: { flexDirection: 'row', gap: 24, marginVertical: 15 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { height: 9, width: 9, borderRadius: 3 },
  rule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.bg },
  chart: { height: 116, flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.line },
  pair: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 1 },
  bar: {
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    backgroundColor: colors.green,
    width: '38%',
    maxWidth: 18,
  },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 13 },
  empty: {
    padding: 22,
    backgroundColor: colors.bg,
    borderRadius: 12,
    textAlign: 'center',
    color: colors.muted,
    marginBottom: 14,
  },
  stat: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    minHeight: 49,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  figure: { fontSize: 14, maxWidth: '50%', fontWeight: '700', textAlign: 'right', color: colors.text },
});
