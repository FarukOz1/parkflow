// Driver sign-up with the car's plate, so the plate read at the gate can be
// linked to this account automatically.
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { api } from '../api/client';
import { Button, Card, Title } from '../components/ui';
import { colors, radius, space } from '../theme';

const PLATE_HINT = /^(0[1-9]|[1-7][0-9]|8[01])\s?[A-Z]{1,3}\s?\d{2,4}$/;

export default function RegisterScreen({ onRegistered, onBack }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', plate: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: k === 'plate' ? v.toUpperCase() : v }));
  const plateOk = PLATE_HINT.test(form.plate.trim());

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { token, user } = await api.register({ ...form, email: form.email.trim() });
      onRegistered(token, user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Title sub="Your space is saved automatically when your plate is read at the entrance.">Create account</Title>
      <Card>
        <Field label="Full name" value={form.name} onChangeText={set('name')} />
        <Field label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Password (min. 8 characters)" value={form.password} onChangeText={set('password')} secureTextEntry />
        <Field label="Licence plate" value={form.plate} onChangeText={set('plate')} autoCapitalize="characters"
          placeholder="34 ABC 123" />
        {form.plate.length > 3 && !plateOk ? <Text style={styles.warn}>Format: province code + letters + digits, e.g. 34 ABC 123</Text> : null}
        <Text style={styles.kvkk}>
          Your plate is used only to find your parking space. Visitor plates are deleted at exit; your own history is kept for 90 days (KVKK No. 6698).
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label={busy ? 'Creating…' : 'Create account'} onPress={submit}
          disabled={busy || !plateOk || !form.name || !form.email || form.password.length < 8} />
      </Card>
      <Pressable onPress={onBack}><Text style={styles.link}>Already have an account? <Text style={{ fontWeight: '700' }}>Sign in</Text></Text></Pressable>
    </ScrollView>
  );
}

function Field({ label, ...props }) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={colors.muted} {...props} />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space(6), paddingTop: space(10) },
  label: { color: colors.muted, fontWeight: '600', marginBottom: space(1) },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space(3.5), marginBottom: space(3), fontSize: 16, color: colors.text },
  warn: { color: colors.amber, marginTop: -space(2), marginBottom: space(3) },
  kvkk: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: space(4) },
  error: { color: colors.red, marginBottom: space(3) },
  link: { color: colors.green, fontSize: 15, textAlign: 'center' },
});
