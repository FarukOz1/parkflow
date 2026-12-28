import { Tap, Icon } from './Design';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

/** @param {{style?: import('react-native').StyleProp<import('react-native').ViewStyle>, children: import('react').ReactNode}} props */
export function Card({ style, children }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** @param {{children:import("react").ReactNode,sub?:string}} props */
export function Title({ children, sub }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      <Text style={styles.title}>{children}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
  );
}

/** @param {{icon?:import("react").ComponentProps<typeof Icon>["name"]|null,label:string,onPress:()=>void,kind?:string,disabled?:boolean}} props */
export function Button({ icon = null, label, onPress, kind = 'primary', disabled = false }) {
  const primary = kind === 'primary';
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={[
        styles.btn,
        { backgroundColor: primary ? colors.green : colors.greenSoft, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {icon && <Icon name={icon} color={primary ? 'white' : colors.greenDark} size={19} />}
      <Text style={[styles.btnText, { color: primary ? '#fff' : colors.greenDark }]}>{label}</Text>
    </Tap>
  );
}

/** @param {{value:number}} props */
export function Bar({ value }) {
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

/** @param {{error:string|null}} props */
export function ErrorNote({ error }) {
  if (!error) return null;
  return <Text style={styles.error}>ParkFlow sunucusuna ulaşılamadı ({error})</Text>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space(5),
    marginBottom: space(4),
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.text,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  title: { letterSpacing: -0.7, fontSize: 28, fontWeight: '700', color: colors.text },
  sub: { fontSize: 15, color: colors.muted, marginTop: space(1) },
  btn: {
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    paddingVertical: space(3.5),
    alignItems: 'center',
  },
  btnText: { textAlign: 'center', flexShrink: 1, fontSize: 16, fontWeight: '600' },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: colors.green },
  error: { color: colors.red, marginBottom: space(3) },
});
