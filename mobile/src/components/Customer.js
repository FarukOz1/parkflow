import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useAuth } from '../auth';
import { Brand, Icon, Reveal, SignOut, Tap } from './Design';
import { colors } from '../theme';
import { currentSite } from '../api/client';

/** @param {{children:import('react').ReactNode,title?:string, onSignOut?:()=>void,demo?:boolean,back?:()=>void,wide?:boolean}} props */
export function CustomerPage({ children, title, onSignOut, demo = false, back, wide = false }) {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const phone = width < 620;
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={c.scroll}
      contentContainerStyle={[c.page, phone && c.phone, wide && { maxWidth: 1260 }]}
    >
      <View style={c.header}>
        <Brand />
        <View style={c.line}>
          {demo && <Text style={c.demo}>Demo</Text>}
          {onSignOut && <SignOut onPress={onSignOut} />}
        </View>
      </View>
      {back ? (
        <Tap onPress={back} style={c.back}>
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="arrow" size={19} />
          </View>
          <Text style={c.action}>Geri dön</Text>
        </Tap>
      ) : (
        <View style={c.context}>
          <Text accessibilityRole="header" style={[c.heading, phone && { fontSize: 24 }]}>
            {title ?? (demo ? 'Park asistanım' : 'Merhaba, ' + user?.name.trim().split(/\s+/)[0])}
          </Text>
          <View style={[c.line, { gap: 5 }]}>
            <Icon name="pin" size={16} color={colors.muted} />
            <Text style={c.muted}>{currentSite().name}</Text>
          </View>
        </View>
      )}
      <Reveal>{children}</Reveal>
    </ScrollView>
  );
}

/** @param {{left:import('react').ReactNode,right:import('react').ReactNode}} props */
export function Columns({ left, right }) {
  const { width } = useWindowDimensions();
  return (
    <View style={[c.stack, width >= 850 && { flexDirection: 'row' }]}>
      <View style={[c.stack, width >= 850 && { flex: 1.12, minWidth: 0 }]}>{left}</View>
      <View style={[c.stack, width >= 850 && { flex: 1, minWidth: 0 }]}>{right}</View>
    </View>
  );
}

/** @param {{glyph:import('react').ComponentProps<typeof Icon>['name'],title:string,extra?:import('react').ReactNode}} props */
export function Section({ glyph, title, extra }) {
  return (
    <View style={c.line}>
      <View style={c.icon}>
        <Icon name={glyph} size={20} />
      </View>
      <Text style={c.title}>{title}</Text>
      {extra}
    </View>
  );
}

/** @param {{text:string,retry?:()=>void}} props */
export function Notice({ text, retry }) {
  return (
    <View accessibilityLiveRegion="polite" style={c.notice}>
      <Text style={[c.muted, { flex: 1 }]}>{text}</Text>
      {retry && (
        <Tap style={c.retry} onPress={retry}>
          <Text style={c.action}>Tekrar dene</Text>
        </Tap>
      )}
    </View>
  );
}

export const c = StyleSheet.create({
  scroll: { backgroundColor: '#F0F5F9' },
  page: { width: '100%', maxWidth: 1112, alignSelf: 'center', paddingHorizontal: 26, paddingBottom: 32 },
  phone: { paddingHorizontal: 15, paddingBottom: 22 },
  header: { minHeight: 72, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  demo: {
    backgroundColor: '#DFE8F1',
    color: '#3E536E',
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: '700',
    borderRadius: 8,
  },
  back: { flexDirection: 'row', gap: 8, minHeight: 46, alignItems: 'center', marginBottom: 8 },
  context: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 5,
    marginBottom: 17,
  },
  heading: { fontSize: 30, fontWeight: '800', letterSpacing: -0.9, color: colors.text },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  stack: { gap: 16 },
  panel: {
    padding: 18,
    borderRadius: 21,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#DFE8F0',
    gap: 15,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontWeight: '800', letterSpacing: -0.5, color: colors.text, fontSize: 19 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: { color: colors.greenDark, fontWeight: '700', fontSize: 14 },
  strong: { fontWeight: '700', fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
  notice: {
    backgroundColor: '#F0F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retry: { minHeight: 44, justifyContent: 'center' },
});
