import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

/** @param {{style?: import('react-native').StyleProp<import('react-native').ViewStyle>, children: import('react').ReactNode}} props */
export function Card({ style, children }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Title({ children, sub }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      <Text style={styles.title}>{children}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

export function Button({ label, onPress, kind = 'primary', disabled = false }) {
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: primary ? colors.green : colors.greenSoft, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      <Text style={[styles.btnText, { color: primary ? '#fff' : colors.greenDark }]}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ value }) {
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return <Text style={styles.error}>Cannot reach the ParkFlow server ({error})</Text>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space(5),
    marginBottom: space(4),
    shadowColor: '#0B3B1E',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  sub: { fontSize: 15, color: colors.muted, marginTop: space(1) },
  btn: { borderRadius: radius.md, paddingVertical: space(3.5), alignItems: 'center' },
  btnText: { fontSize: 16, fontWeight: '600' },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.green },
  error: { color: colors.red, marginBottom: space(3) },
});
