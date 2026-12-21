// Manual system on the operator panel: when a camera is broken or a plate cannot
// be read, staff register entries, exits and spaces by hand. Every action is
// stored with the operator's name (operator_actions table).
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { formatTime } from '../format';
import { colors, radius, space } from '../theme';

export default function ManualControlCard({ plate, setPlate, spaceId, setSpaceId, onChanged }) {
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: actions, refresh } = usePolling(api.operator.actions, 5000);

  async function run(label, fn) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: `✓ ${label}: ${describe(r)}` });
      await refresh();
      onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: `✗ ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  const sid = spaceId.trim().toUpperCase();
  return (
    <Card>
      <Text style={styles.title}>Manual control</Text>
      <Text style={styles.muted}>For a broken camera or an unreadable plate. Tap a space on the map to fill it in.</Text>
      <View style={styles.inputs}>
        <TextInput style={[styles.input, { flex: 3 }]} value={plate} onChangeText={setPlate} placeholder="Plate, e.g. 34 ABC 123"
          autoCapitalize="characters" autoCorrect={false} />
        <TextInput style={[styles.input, { flex: 2 }]} value={spaceId} onChangeText={setSpaceId} placeholder="Space, e.g. B2-A3"
          autoCapitalize="characters" autoCorrect={false} />
      </View>
      <View style={styles.buttons}>
        <Btn label="Entry" disabled={busy || !plate} onPress={() => run('Entry', () => api.operator.manualEntry(plate))} />
        <Btn label="Park in space" disabled={busy || !plate || !sid} onPress={() => run('Park', () => api.operator.manualPark(plate, sid))} />
        <Btn label="Exit" disabled={busy || !plate} onPress={() => run('Exit', () => api.operator.manualExit(plate))} />
      </View>
      <View style={styles.buttons}>
        <Btn soft label="Mark space occupied" disabled={busy || !sid} onPress={() => run('Space', () => api.operator.manualSpace(sid, 'occupied'))} />
        <Btn soft label="Mark space free" disabled={busy || !sid} onPress={() => run('Space', () => api.operator.manualSpace(sid, 'free'))} />
      </View>
      {msg && <Text style={[styles.msg, { color: msg.ok ? colors.greenDark : colors.red }]}>{msg.text}</Text>}

      {actions?.length > 0 && (
        <View style={{ marginTop: space(3) }}>
          <Text style={styles.sub}>Operator log</Text>
          {actions.slice(0, 6).map((a) => (
            <View key={a.id} style={styles.row}>
              <Text style={styles.time}>{formatTime(a.at)}</Text>
              <Text style={styles.action}>{a.action}</Text>
              <Text style={styles.detail} numberOfLines={1}>{[a.plate, a.spaceId, a.detail].filter(Boolean).join(' · ')}</Text>
              <Text style={styles.time} numberOfLines={1}>{a.by}</Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

function describe(r) {
  if (r.status === 'entered') return `${r.plate} entered`;
  if (r.status === 'duplicate') return `${r.plate} is already inside`;
  if (r.status === 'parked') return `${r.plate} → ${r.spaceId}${r.movedFrom ? ` (moved from ${r.movedFrom})` : ''}${r.createdSession ? ' (entry registered too)' : ''}`;
  if (r.status === 'exited') return `${r.plate} left, fee ₺${r.estimatedFee}`;
  if (r.status === 'unchanged') return 'nothing to change';
  if (r.status === 'occupied') return `${r.spaceId} occupied${r.matched ? `, guessed ${r.matched.plate}` : ''}`;
  if (r.status === 'free') return `${r.spaceId} free${r.closed ? `, visit closed (₺${r.closed.estimatedFee})` : ''}`;
  return r.status;
}

function Btn({ label, onPress, disabled, soft }) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.btn, soft ? styles.btnSoft : styles.btnPrimary, { opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      <Text style={[styles.btnText, { color: soft ? colors.greenDark : '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  sub: { fontWeight: '700', color: colors.text, marginBottom: space(1) },
  muted: { color: colors.muted, marginTop: space(1) },
  inputs: { flexDirection: 'row', gap: space(2), marginTop: space(3) },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: space(3), paddingVertical: space(3),
    fontSize: 15, fontWeight: '700', color: colors.text, backgroundColor: '#fff', minWidth: 0 },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(2) },
  btn: { flex: 1, borderRadius: radius.md, paddingVertical: space(3), alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  msg: { marginTop: space(3), fontWeight: '600' },
  row: { flexDirection: 'row', gap: space(2), paddingVertical: space(1.5), borderBottomWidth: 1, borderBottomColor: colors.line, alignItems: 'center' },
  time: { color: colors.muted, fontSize: 12, width: 64 },
  action: { fontWeight: '700', color: colors.text, width: 88, fontSize: 13 },
  detail: { flex: 1, color: colors.text, fontSize: 13 },
});
