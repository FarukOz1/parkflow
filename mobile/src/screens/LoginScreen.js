import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, BASE_URL } from '../api/client';
import { Button, Card } from '../components/ui';
import { colors, radius, space } from '../theme';

// Prototype login. The demo account is created by the backend seed.
export default function LoginScreen({ onLogin, onRegister }) {
  const [email, setEmail] = useState('demo@parkflow.app');
  const [password, setPassword] = useState('parkflow123');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { token, user } = await api.login(email.trim(), password);
      onLogin(token, user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.logo}><Text style={styles.logoP}>P</Text></View>
      <Text style={styles.brand}>ParkFlow</Text>
      <Text style={styles.tag}>Find a space. Remember your car.</Text>
      <Card style={{ width: '100%' }}>
        <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none"
          keyboardType="email-address" placeholder="Email" />
        <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
          placeholder="Password" onSubmitEditing={submit} returnKeyType="go" />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={busy} />
      </Card>
      <Pressable onPress={onRegister} style={{ marginBottom: space(4) }}>
        <Text style={styles.link}>New to ParkFlow? <Text style={{ fontWeight: '700' }}>Create an account</Text></Text>
      </Pressable>
      <Text style={styles.hint}>API: {BASE_URL}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space(6) },
  logo: { width: 72, height: 72, borderRadius: radius.lg, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  logoP: { color: '#fff', fontSize: 40, fontWeight: '800' },
  brand: { fontSize: 30, fontWeight: '800', color: colors.text, marginTop: space(3) },
  tag: { color: colors.muted, marginBottom: space(6), marginTop: space(1) },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space(3.5), marginBottom: space(3), fontSize: 16 },
  error: { color: colors.red, marginBottom: space(3) },
  link: { color: colors.green, fontSize: 15 },
  hint: { color: colors.muted, fontSize: 12 },
});
