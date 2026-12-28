import { router } from 'expo-router';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { colors } from '../theme';
import { Icon, Tap } from './Design';
import CityScene from './CityScene';

export default function CityLink({ compact = false }) {
  const { width } = useWindowDimensions();
  const phone = width < 620;
  const body = compact ? (
    <View style={s.inline}>
      <Icon name="map" size={21} />
      <Text style={s.inlineLabel}>İstanbul’da otopark bul</Text>
      <Icon name="arrow" size={18} />
    </View>
  ) : (
    <View style={[s.banner, phone && s.phone]}>
      <View pointerEvents="none" accessible={false} style={[s.scene, phone && s.phoneScene]}>
        <CityScene />
      </View>
      <View style={s.label}>
        <Icon name="pin" size={15} color={colors.mint} />
        <Text style={s.tag}>İSPARK</Text>
      </View>
      <Text
        accessibilityRole="header"
        style={[s.heading, phone && s.small, width < 360 && { fontSize: 21, lineHeight: 25 }]}
      >
        İstanbul’da{'\n'}otopark bul
      </Text>
      <View style={[s.action, phone && s.smallAction]}>
        <Text style={[s.button, phone && { fontSize: 13 }]}>Haritayı aç</Text>
        <Icon name="arrow" size={18} color={colors.text} />
      </View>
    </View>
  );
  return (
    <Tap accessibilityLabel="İstanbul’da otopark bul" style={s.full} onPress={() => router.push('/istanbul')}>
      {body}
    </Tap>
  );
}
const s = StyleSheet.create({
  full: { width: '100%' },
  banner: {
    width: '100%',
    minHeight: 264,
    borderRadius: 26,
    backgroundColor: colors.text,
    overflow: 'hidden',
    paddingHorizontal: 36,
    paddingVertical: 30,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  phone: { minHeight: 174, paddingHorizontal: 17, paddingVertical: 17, borderRadius: 21 },
  scene: { position: 'absolute', right: 0, top: 0, height: '100%', width: '83%', maxWidth: 702 },
  phoneScene: { width: '105%' },
  label: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  tag: { fontWeight: '800', letterSpacing: 2, fontSize: 12, color: colors.mint },
  heading: {
    fontWeight: '800',
    fontSize: 43,
    lineHeight: 46,
    letterSpacing: -1.7,
    color: 'white',
    marginTop: 12,
    marginBottom: 22,
  },
  small: { fontSize: 25, lineHeight: 28, letterSpacing: -0.8, marginTop: 7, marginBottom: 14 },
  action: {
    minHeight: 46,
    paddingHorizontal: 19,
    backgroundColor: colors.mint,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
  },
  smallAction: { paddingHorizontal: 12, minHeight: 44, gap: 7, borderRadius: 12 },
  button: { fontSize: 15, fontWeight: '800', color: colors.text },
  inline: {
    width: '100%',
    backgroundColor: colors.greenSoft,
    borderRadius: 15,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inlineLabel: { fontWeight: '700', flex: 1, color: colors.greenDark },
});
