// The car park's tariff (İSPARK bands) with the driver's current band highlighted.
import { StyleSheet, Text, View } from 'react-native';
import { Card } from './ui';
import { formatMoney } from '../format';
import { colors, radius, space } from '../theme';

export default function TariffCard({ tariff, currentBand }) {
  if (!tariff) return null;
  return (
    <Card>
      <Text style={styles.title}>Tariff</Text>
      <Text style={styles.muted}>The fee starts when your car is parked in a space. Driving in and looking for a space is free.</Text>
      {tariff.bands ? (
        <View style={styles.table}>
          {tariff.bands.map((b) => {
            const on = b.label === currentBand;
            return (
              <View key={b.label} style={[styles.row, on && styles.rowOn]}>
                <Text style={[styles.band, on && styles.on]}>{b.label}{on ? '  · you are here' : ''}</Text>
                <Text style={[styles.fee, on && styles.on]}>{formatMoney(b.fee, tariff.currency)}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.muted, { marginTop: space(2) }]}>
          {formatMoney(tariff.firstHourFee, tariff.currency)} first hour, {formatMoney(tariff.hourlyFee, tariff.currency)} each started hour
        </Text>
      )}
      {tariff.bands ? <Text style={styles.note}>After a full day, the bands start again for the next day.</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  muted: { color: colors.muted, marginTop: space(1), lineHeight: 20 },
  table: { marginTop: space(3), borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space(3), paddingHorizontal: space(4),
    borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card },
  rowOn: { backgroundColor: colors.greenSoft },
  band: { fontWeight: '600', color: colors.text },
  fee: { fontWeight: '700', color: colors.text },
  on: { color: colors.greenDark, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 12, marginTop: space(2) },
});
