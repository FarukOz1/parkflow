import { useState } from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet } from 'react-native';
import { Tap, Icon } from '../components/Design';
import { Notice } from '../components/Customer';
import { BASE_URL } from '../api/client';
import { colors } from '../theme';
import CityMap from '../components/CityMap';

// Istanbul's public inventory is independent of the selected facility and auth token.
const url = BASE_URL.replace(/\/api\/?$/, '') + '/city/?embedded=1';

export default function Istanbul() {
  const [error, setError] = useState(false);
  return (
    <SafeAreaView style={s.page}>
      <View style={s.header}>
        <Tap style={s.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="arrow" size={18} />
          </View>
          <Text style={s.action}>Geri dön</Text>
        </Tap>
        <Text accessibilityRole="header" style={s.heading}>
          İstanbul otoparkları
        </Text>
      </View>
      {error ? (
        <Notice text="Harita yüklenemedi. Bağlantınızı kontrol edin." retry={() => setError(false)} />
      ) : (
        <CityMap url={url} onError={() => setError(true)} />
      )}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'white' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    gap: 16,
    minHeight: 50,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  action: { color: colors.greenDark, fontWeight: '700' },
  heading: { fontWeight: '800', fontSize: 17, color: colors.text, flex: 1 },
});
