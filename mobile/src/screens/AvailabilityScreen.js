// Parking Availability (FR4): free spaces on each floor.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Bar, Card, ErrorNote, Title } from '../components/ui';
import { colors, space } from '../theme';

export default function AvailabilityScreen({ go }) {
  const { data: levels, error } = usePolling(api.levels);

  return (
    <ScrollView contentContainerStyle={{ padding: space(5) }}>
      <Title sub="Updated every few seconds from the cameras">Availability</Title>
      <ErrorNote error={error} />
      {levels?.map((l) => {
        const ratio = l.totalSpaces ? l.freeSpaces / l.totalSpaces : 0;
        return (
          <Pressable key={l.id} onPress={() => go('map', { levelId: l.id })}>
            <Card>
              <View style={styles.head}>
                <Text style={styles.name}>{l.name}</Text>
                <Text style={styles.count}>
                  <Text style={{ color: l.freeSpaces ? colors.green : colors.red }}>{l.freeSpaces}</Text> / {l.totalSpaces}
                </Text>
              </View>
              <Bar value={ratio} />
              <Text style={styles.link}>View map ›</Text>
            </Card>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space(3) },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  count: { fontSize: 18, fontWeight: '700', color: colors.muted },
  link: { color: colors.green, fontWeight: '600', marginTop: space(3) },
});
