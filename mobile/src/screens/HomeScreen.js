// Home Dashboard (Figure 4.1.6): free spaces at a glance + my car shortcut.
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Bar, Card, ErrorNote, Title } from '../components/ui';
import { formatDuration, formatMoney } from '../format';
import { colors, space } from '../theme';

export default function HomeScreen({ user, go, onSignOut }) {
  const { data: levels, error } = usePolling(api.levels);
  const { data: active } = usePolling(api.activeSession);
  const free = levels?.reduce((n, l) => n + l.freeSpaces, 0) ?? 0;
  const total = levels?.reduce((n, l) => n + l.totalSpaces, 0) ?? 0;
  const session = active?.session;

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Pressable onPress={onSignOut} style={styles.signOut} accessibilityRole="button">
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
      <Title sub="ParkFlow Demo AVM">Hello, {user.name.split(' ')[0]}</Title>
      <ErrorNote error={error} />

      <Card style={styles.hero}>
        <Text style={styles.heroLabel}>Free spaces now</Text>
        <Text style={styles.heroNum}>{levels ? free : '–'}<Text style={styles.heroOf}> / {total}</Text></Text>
        <Bar value={total ? free / total : 0} />
      </Card>

      <Pressable onPress={() => go('vehicle')}>
        <Card>
          <Text style={styles.label}>My vehicle</Text>
          {session?.space ? (
            <>
              <Text style={styles.big}>{session.space.levelId} · {session.space.code}</Text>
              <Text style={styles.muted}>
                {session.plate} · parked {formatDuration(session.durationMinutes)}
                {session.estimatedFee != null ? ` · ${formatMoney(session.estimatedFee, session.currency)} so far` : ''}
              </Text>
            </>
          ) : session ? (
            <Text style={styles.muted}>{session.plate} entered – looking for your space…</Text>
          ) : (
            <Text style={styles.muted}>No active parking. Your space will appear here automatically.</Text>
          )}
        </Card>
      </Pressable>

      <Text style={styles.section}>Levels</Text>
      {levels?.map((l) => (
        <Pressable key={l.id} onPress={() => go('map', { levelId: l.id })}>
          <Card style={styles.row}>
            <Text style={styles.levelName}>{l.name}</Text>
            <Text style={[styles.levelFree, l.freeSpaces === 0 && { color: colors.red }]}>{l.freeSpaces} free</Text>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: space(5) },
  signOut: { position: 'absolute', right: space(5), top: space(6), zIndex: 1 },
  signOutText: { color: colors.muted, fontWeight: '600' },
  hero: { backgroundColor: colors.greenSoft },
  heroLabel: { color: colors.greenDark, fontWeight: '600' },
  heroNum: { fontSize: 56, fontWeight: '800', color: colors.greenDark, marginVertical: space(1) },
  heroOf: { fontSize: 22, fontWeight: '600', color: colors.muted },
  label: { color: colors.muted, fontWeight: '600', marginBottom: space(1) },
  big: { fontSize: 28, fontWeight: '800', color: colors.text },
  muted: { color: colors.muted, marginTop: space(1) },
  section: { fontSize: 18, fontWeight: '700', color: colors.text, marginVertical: space(2) },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space(4) },
  levelName: { fontSize: 17, fontWeight: '600', color: colors.text },
  levelFree: { fontSize: 17, fontWeight: '700', color: colors.green },
});

