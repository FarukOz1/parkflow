import { Tap, Brand } from '../components/Design';
// Driver sign-up with the car's plate, so the plate read at the gate can be
// linked to this account automatically.
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, currentSite } from '../api/client';
import { Button, Card, Title } from '../components/ui';
import { colors, radius, space } from '../theme';

const PLATE_HINT = /^(0[1-9]|[1-7][0-9]|8[01])\s?[A-Z]{1,3}\s?\d{2,4}$/;

/** @param {{onRegistered:import('../auth').Auth['signIn'],onBack:()=>void}} props */
export default function RegisterScreen({ onRegistered, onBack }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', plate: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (/** @type {keyof typeof form} */ k) => (/** @type {string} */ v) => setForm((f) => ({ ...f, [k]: k === 'plate' ? v.toUpperCase() : v }));
  const plateOk = PLATE_HINT.test(form.plate.trim());

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { token, user } = await api.register({ ...form, email: form.email.trim() });
      onRegistered(token, user);
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(
        message.includes('email is already')
          ? 'Bu e-posta zaten kayıtlı.'
          : message.includes('plate is already')
            ? 'Bu plaka başka bir hesaba bağlı.'
            : message.includes('invalid email')
              ? 'Geçerli bir e-posta girin.'
              : message.includes('name is required')
                ? 'Adınızı ve soyadınızı girin.'
                : 'Hesap oluşturulamadı. Bilgilerinizi kontrol edin.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <View style={{ marginBottom: 22 }}>
        <Brand />
      </View>
      <Title sub={currentSite().name + ' · Girişte plakanız okunduğunda park kaydınız hesabınızla eşleşir.'}>
        Müşteri hesabı oluştur
      </Title>
      <Card>
        <Field label="Ad soyad" value={form.name} onChangeText={set('name')} />
        <Field
          label="E-posta"
          value={form.email}
          onChangeText={set('email')}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Field
          label="Şifre (en az 8 karakter)"
          value={form.password}
          onChangeText={set('password')}
          secureTextEntry
        />
        <Field
          label="Plaka"
          value={form.plate}
          onChangeText={set('plate')}
          autoCapitalize="characters"
          placeholder="34 ABC 123"
        />
        {form.plate.length > 3 && !plateOk ? <Text style={styles.warn}>Örnek plaka 34 ABC 123</Text> : null}
        <Text style={styles.kvkk}>
          Plakanız park kaydınızı bulmak için kullanılır. Park geçmişiniz 90 gün saklanır.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          icon="arrow"
          label={busy ? 'Oluşturuluyor…' : 'Müşteri hesabı oluştur'}
          onPress={submit}
          disabled={busy || !plateOk || !form.name || !form.email || form.password.length < 8}
        />
      </Card>
      <Tap onPress={onBack}>
        <Text style={styles.link}>
          Zaten hesabınız var mı? <Text style={{ fontWeight: '700' }}>Giriş yap</Text>
        </Text>
      </Tap>
    </ScrollView>
  );
}

/** @param {import("react-native").TextInputProps & {label:string}} props */
function Field({ label, ...props }) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        placeholderTextColor={colors.muted}
        {...props}
      />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: space(5), paddingTop: space(10) },
  label: { color: colors.muted, fontWeight: '600', marginBottom: space(1) },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: space(3.5),
    marginBottom: space(3),
    fontSize: 16,
    color: colors.text,
  },
  warn: { color: colors.amber, marginTop: -space(2), marginBottom: space(3) },
  kvkk: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: space(4) },
  error: { color: colors.red, marginBottom: space(3) },
  link: { color: colors.green, fontSize: 15, textAlign: 'center' },
});
