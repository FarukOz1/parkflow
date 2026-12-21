import { useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../api/client';
import { checkPlate } from '../components/PlateScanCard';
import { formatDuration, formatMoney, formatTime } from '../format';
import { usePolling } from '../hooks/usePolling';
import { colors } from '../theme';

/** @param {{onSignOut: () => void}} props */
export default function DemoScreen({ onSignOut }) {
  const [input, setInput] = useState('');
  const [plate, setPlate] = useState('');
  const [invalid, setInvalid] = useState(false);
  const checked = checkPlate(input);

  function search() {
    if (!checked.plate) return setInvalid(true);
    Keyboard.dismiss();
    setInput(checked.plate);
    setPlate(checked.plate);
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      <View style={styles.wrap}>
        <View style={styles.header}>
          <Text style={styles.logo}>P</Text>
          <Text style={styles.brand}>ParkFlow</Text>
          <Pressable accessibilityRole="button" onPress={onSignOut} hitSlop={8}>
            <Text style={styles.link}>Sign out</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>Find my car</Text>
        <Text style={styles.hint}>Enter your plate to see your space and parking fee.</Text>
        <View style={[styles.plate, invalid && { borderColor: colors.red }]}>
          <View style={styles.strip}><Text style={styles.tr}>TR</Text></View>
          <TextInput
            style={styles.input} placeholder="34 ABC 123" placeholderTextColor="#87938D"
            accessibilityLabel="Licence plate" autoCorrect={false} autoCapitalize="characters"
            returnKeyType="search" value={input} selectTextOnFocus
            onChangeText={(value) => { setInput(value.toUpperCase()); setPlate(''); setInvalid(false); }}
            onSubmitEditing={search}
          />
        </View>
        {invalid && <Text style={styles.error}>{checked.error || 'Enter your licence plate.'}</Text>}
        {plate ? (
          <>
            <Result key={plate} plate={plate} />
            <Pressable accessibilityRole="button" style={styles.clear} onPress={() => { setPlate(''); setInput(''); }}>
              <Text style={styles.link}>Search another plate</Text>
            </Pressable>
          </>
        ) : (
          <Pressable accessibilityRole="button" onPress={search} style={({ pressed }) => [styles.button, pressed && { opacity: .8 }]}>
            <Text style={styles.buttonText}>Find parking details</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}

/** @typedef {{space: null | {levelId:string, code:string}, state:string, entryTime:string, parkedTime:string,
 * durationMinutes:number, estimatedFee:number | null, currency:string, nextFee:number, nextFeeAt:string | null}} Visit */
/** @param {{plate:string}} props */
function Result({ plate }) {
  const { data, error, refresh } = usePolling(() => api.lookupSession(plate));
  const result = /** @type {{session: Visit | null} | null} */ (data);
  if (error) return (
    <Pressable style={styles.panel} accessibilityRole="button" onPress={refresh}>
      <Text style={styles.error}>Could not load your visit. Tap to retry.</Text>
    </Pressable>
  );
  if (!result) return <ActivityIndicator accessibilityLabel="Searching" color={colors.greenDark} style={styles.clear} />;
  const visit = result.session;
  if (!visit) return (
    <View style={styles.panel}>
      <Text style={styles.heading}>No active visit found</Text>
      <Text style={styles.hint}>Check your plate or ask the operator to confirm your entry.</Text>
    </View>
  );
  if (!visit.space) return (
    <View style={styles.panel}>
      <Text style={styles.heading}>Entered at {formatTime(visit.entryTime)}</Text>
      <Text style={styles.hint}>Waiting for your parking space. Your fee starts when you park.</Text>
    </View>
  );
  return (
    <View style={styles.result}>
      <View style={styles.summary}>
        <View style={styles.cell}>
          <Text style={styles.caption}>{visit.state === 'UNCONFIRMED' ? 'Possible space' : 'Parking space'}</Text>
          <Text style={styles.number}>{visit.space.code}</Text>
          <Text style={styles.floor}>Floor {visit.space.levelId}</Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.caption}>Estimated fee</Text>
          <Text style={styles.fee} adjustsFontSizeToFit numberOfLines={1}>
            {visit.estimatedFee == null ? '—' : formatMoney(visit.estimatedFee, visit.currency)}
          </Text>
        </View>
      </View>
      <View style={styles.details}>
        <Row label="Parked for" value={formatDuration(visit.durationMinutes)} />
        <Row label="Entry time" value={formatTime(visit.entryTime)} />
        {visit.parkedTime && <Row label="Parked at" value={formatTime(visit.parkedTime)} />}
        {visit.nextFeeAt && <Row label="Next fee" value={`${formatMoney(visit.nextFee, visit.currency)} at ${formatTime(visit.nextFeeAt)}`} />}
      </View>
    </View>
  );
}

/** @param {{label:string, value:string}} props */
function Row({ label, value }) {
  return <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', paddingHorizontal: 20, paddingBottom: 20 },
  wrap: { width: '100%', maxWidth: 456 },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: 20, marginBottom: 20 },
  logo: { backgroundColor: colors.greenDark, color: '#fff', width: 34, lineHeight: 34, textAlign: 'center', borderRadius: 10, fontSize: 23, fontWeight: '900', overflow: 'hidden' },
  brand: { flex: 1, marginLeft: 9, fontSize: 20, fontWeight: '800', color: colors.text },
  link: { color: colors.greenDark, fontWeight: '700', fontSize: 15, paddingVertical: 10 },
  title: { fontSize: 32, fontWeight: '800', letterSpacing: -1, color: colors.text },
  hint: { color: '#52645A', fontSize: 16, lineHeight: 23, marginTop: 6 },
  plate: { marginTop: 20, flexDirection: 'row', backgroundColor: 'white', borderRadius: 12, borderWidth: 2, borderColor: '#20362B', overflow: 'hidden' },
  strip: { backgroundColor: '#1244A0', width: 37, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 7 },
  tr: { color: 'white', fontWeight: '800', fontSize: 13 },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 6, height: 60, fontSize: 24, fontWeight: '800', letterSpacing: 1.3, textAlign: 'center', color: colors.text },
  error: { color: '#AC2727', marginTop: 8 },
  button: { backgroundColor: colors.greenDark, alignItems: 'center', borderRadius: 12, padding: 16, marginTop: 14 },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 17 },
  clear: { alignItems: 'center', paddingVertical: 12 },
  panel: { marginTop: 18, backgroundColor: 'white', padding: 20, borderRadius: 16 },
  heading: { fontSize: 19, color: colors.text, fontWeight: '700' },
  result: { marginTop: 18, backgroundColor: 'white', borderRadius: 18, overflow: 'hidden' },
  summary: { flexDirection: 'row', backgroundColor: '#104C36', padding: 18, gap: 10 },
  cell: { flex: 1 },
  caption: { color: '#C5EBD7', fontSize: 14, fontWeight: '600' },
  number: { fontSize: 44, color: 'white', fontWeight: '800' },
  floor: { color: 'white', fontWeight: '600', fontSize: 16 },
  fee: { color: 'white', fontWeight: '800', fontSize: 26, marginTop: 10 },
  details: { paddingHorizontal: 18, paddingVertical: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', paddingVertical: 8, gap: 4 },
  label: { color: '#52645A', fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700' },
});
