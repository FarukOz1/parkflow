import { Redirect, router } from 'expo-router';
import { Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../auth';
import { colors } from '../../theme';
import PlateScanCard from '../../components/PlateScanCard';
import { Button } from '../../components/ui';
import { CustomerPage, Columns } from '../../components/Customer';

export default function Account() {
  const { user, signOut } = useAuth();
  if (user?.role !== 'driver') return <Redirect href="/" />;
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name[0])
    .join('')
    .toLocaleUpperCase('tr');
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
      <CustomerPage title="Müşteri hesabım">
        <Columns
          left={
            <View style={s.profile}>
              <View style={s.avatar}>
                <Text style={s.initials}>{initials}</Text>
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={s.name}>{user.name}</Text>
                <Text selectable style={s.email}>
                  {user.email}
                </Text>
              </View>
            </View>
          }
          right={
            <>
              <PlateScanCard />
              <Button
                icon="exit"
                kind="secondary"
                label="Çıkış yap"
                onPress={() => {
                  signOut();
                  router.replace('/login');
                }}
              />
            </>
          }
        />
      </CustomerPage>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    padding: 23,
    backgroundColor: colors.text,
    borderRadius: 21,
  },
  avatar: {
    height: 54,
    width: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.mint,
  },
  initials: { fontSize: 20, fontWeight: '800', color: colors.text },
  name: { fontWeight: '800', fontSize: 21, color: 'white', letterSpacing: -0.5 },
  email: { color: '#CEDBEF', lineHeight: 20 },
});
