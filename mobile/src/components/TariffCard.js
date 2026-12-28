// The car park's tariff (İSPARK bands) with the driver's current band highlighted.
import { StyleSheet, Text, View } from 'react-native';
import { c, Section } from './Customer';
import { bandName, formatMoney } from '../format';
import { colors, radius, space } from '../theme';

/** @typedef {{bands?:{label:string,fee:number}[],currency:string,firstHourFee:number,hourlyFee:number}} Tariff */
/** @param {{tariff?:Tariff|null,currentBand?:string|null}} props */
export default function TariffCard({ tariff, currentBand }) {
  if (!tariff) return null;
  return (
    <View style={c.panel}>
      <Section glyph="card" title="Ücret tarifesi" />
      <Text style={styles.muted}>Ücret, araç park ettiğinde başlar. Yer ararken geçen süre ücretsizdir.</Text>
      {tariff.bands ? (
        <View style={styles.table}>
          {tariff.bands.map((b) => {
            const on = b.label === currentBand;
            return (
              <View key={b.label} style={[styles.row, on && styles.rowOn]}>
                <Text style={[styles.band, on && styles.on]}>
                  {bandName(b.label)}
                  {on ? '  · güncel tarife' : ''}
                </Text>
                <Text style={[styles.fee, on && styles.on]}>{formatMoney(b.fee, tariff.currency)}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.muted, { lineHeight: 18 }]}>
          {formatMoney(tariff.firstHourFee, tariff.currency)} ilk saat,{' '}
          {formatMoney(tariff.hourlyFee, tariff.currency)} sonraki her saat
        </Text>
      )}
      {tariff.bands ? (
        <Text style={styles.note}>24 saat dolduğunda tarife yeni gün için tekrar başlar.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  muted: { color: colors.muted, marginTop: space(1), lineHeight: 20 },
  table: {
    marginTop: space(3),
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space(3),
    paddingHorizontal: space(4),
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.card,
  },
  rowOn: { backgroundColor: colors.greenSoft },
  band: { fontWeight: '600', color: colors.text },
  fee: { fontWeight: '700', color: colors.text },
  on: { color: colors.greenDark, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
