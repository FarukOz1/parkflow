import CityLink from '../components/CityLink';
import { useState } from 'react';
import { useWindowDimensions, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePolling } from '../hooks/usePolling';
import { api, chooseSite, currentSite } from '../api/client';
import { Tap, Icon, Skyline, Reveal, Brand } from '../components/Design';
import { Button } from '../components/ui';
import { colors } from '../theme';

/** @typedef {'driver'|'operator'} Role */
/** @param {{onLogin:(token:string,user:any)=>void,onRegister:()=>void}} props */
export default function LoginScreen({ onLogin, onRegister }) {
  const [role, setRole] = useState(/** @type {Role|null} */ (null));
  const wide = useWindowDimensions().width >= 850;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
      <View style={[s.shell, wide && s.wide]}>
        {wide || !role ? (
          <Skyline wide={wide} />
        ) : (
          <View style={s.compact}>
            <Brand />
          </View>
        )}
        <View style={[s.form, wide && s.desktop]}>
          <Reveal key={role || 'start'}>
            {role ? (
              <Credentials role={role} back={() => setRole(null)} onLogin={onLogin} onRegister={onRegister} />
            ) : (
              <>
                <Text style={s.eyebrow}>01 / 02 HESAP SEÇİMİ</Text>
                <Text style={s.title}>Hoş geldiniz</Text>
                <Text style={s.hint}>ParkFlow’u nasıl kullanacaksınız?</Text>
                <Tap
                  accessibilityLabel="Müşteri hesabı"
                  style={[s.choice, s.customer]}
                  onPress={() => setRole('driver')}
                >
                  <View style={[s.tile, { backgroundColor: colors.mint }]}>
                    <Icon name="car" size={27} color={colors.text} />
                  </View>
                  <View style={s.body}>
                    <Text style={s.heading}>Müşteri hesabı</Text>
                    <Text style={s.copy}>İstanbul’da otopark bul, plakanla yerini ve ücretini gör.</Text>
                  </View>
                  <Icon name="arrow" color={colors.greenDark} />
                </Tap>
                <Tap
                  accessibilityLabel="Operatör yönetimi"
                  style={[s.choice, s.operator]}
                  onPress={() => setRole('operator')}
                >
                  <View style={[s.tile, { backgroundColor: '#28466B' }]}>
                    <Icon name="grid" size={24} color={colors.mint} />
                  </View>
                  <View style={s.body}>
                    <Text style={[s.heading, { color: 'white' }]}>Operatör yönetimi</Text>
                    <Text style={[s.copy, { color: '#D1E0F1' }]}>
                      Giriş ve çıkışları, park yerlerini ve kameraları yönet.
                    </Text>
                  </View>
                  <Icon name="arrow" color={colors.mint} />
                </Tap>
              </>
            )}
          </Reveal>
        </View>
      </View>
    </ScrollView>
  );
}

/** @param {{role:Role,back:()=>void,onLogin:(token:string,user:any)=>void,onRegister:()=>void}} props */
function Credentials({ role, back, onLogin, onRegister }) {
  const operator = role === 'operator';
  const [selected, setSelected] = useState(currentSite().id);
  const { data, error: siteError } = usePolling(api.sites, 5000);
  const sites = /** @type {{id:string,name:string,free:number,total:number}[]|null} */ (data);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [focus, setFocus] = useState('');
  async function submit(demo = false) {
    if (busy) return;
    if (!demo && (!email.trim() || !password)) {
      setError('E-posta ve şifrenizi girin.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { token, user } = demo
        ? await api.login('demo@parkflow.app', 'parkflow123')
        : await api.login(email.trim(), password);
      if (user.role !== role) {
        setError(
          operator
            ? 'Bu hesap müşteriye ait. Müşteri girişini seçin.'
            : 'Bu hesap operatöre ait. Operatör girişini seçin.',
        );
        return;
      }
      onLogin(token, user);
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'invalid email or password'
          ? 'Bu tesiste e-posta veya şifre eşleşmedi.'
          : 'Bağlantı kurulamadı. Lütfen tekrar deneyin.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <View style={s.step}>
        <Tap style={s.back} disabled={busy} onPress={back}>
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="arrow" size={17} />
          </View>
          <Text style={s.link}>Hesap seçimi</Text>
        </Tap>
        <Text style={s.eyebrow}>02 / 02</Text>
      </View>
      <Text style={s.title}>{operator ? 'Operatör girişi' : 'Müşteri girişi'}</Text>
      {!operator && (
        <View style={{ marginVertical: 12 }}>
          <CityLink compact />
        </View>
      )}
      <Text style={s.hint}>
        {operator ? 'Yöneteceğiniz tesisi seçin.' : 'Hesabınızın kayıtlı olduğu tesisi seçin.'}
      </Text>
      {siteError && <Text style={s.error}>Tesis listesi alınamadı.</Text>}
      <View accessibilityRole="radiogroup" style={{ gap: 7, marginBottom: 15 }}>
        {sites?.map((site) => {
          const active = site.id === selected;
          return (
            <Tap
              key={site.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              disabled={busy}
              style={[s.site, active && s.active]}
              onPress={() => {
                chooseSite(site);
                setSelected(site.id);
                setError('');
              }}
            >
              <Icon name="pin" size={18} color={active ? colors.greenDark : colors.muted} />
              <Text style={s.name}>{site.name}</Text>
              <Text style={s.count}>
                {site.free}/{site.total} boş
              </Text>
              <View style={[s.radio, active && s.checked]}>
                {active && <Icon name="check" color="white" size={15} />}
              </View>
            </Tap>
          );
        })}
      </View>
      <Text style={s.label}>E-posta</Text>
      <View style={[s.field, focus === 'email' && s.focus]}>
        <Icon name="mail" color={colors.muted} size={18} />
        <TextInput
          style={s.input}
          value={email}
          onChangeText={setEmail}
          onFocus={() => setFocus('email')}
          onBlur={() => setFocus('')}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="E-posta adresiniz"
          accessibilityLabel="E-posta"
          autoComplete="email"
        />
      </View>
      <Text style={s.label}>Şifre</Text>
      <View style={[s.field, focus === 'password' && s.focus]}>
        <Icon name="lock" color={colors.muted} size={18} />
        <TextInput
          style={s.input}
          value={password}
          onChangeText={setPassword}
          onFocus={() => setFocus('password')}
          onBlur={() => setFocus('')}
          secureTextEntry={!show}
          autoCapitalize="none"
          placeholder="Şifreniz"
          accessibilityLabel="Şifre"
          autoComplete="current-password"
          onSubmitEditing={() => submit()}
          returnKeyType="go"
        />
        <Tap
          accessibilityLabel={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
          hitSlop={9}
          onPress={() => setShow(!show)}
        >
          <Icon name="eye" color={show ? colors.green : colors.muted} />
        </Tap>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      <Button
        label={busy ? 'Giriş yapılıyor…' : operator ? 'Yönetim paneline gir' : 'Hesabıma gir'}
        icon="arrow"
        disabled={busy}
        onPress={() => submit()}
      />
      {!operator && (
        <>
          <Tap disabled={busy} style={s.signup} onPress={onRegister}>
            <Text style={s.link}>Yeni müşteri hesabı oluştur</Text>
          </Tap>
          {__DEV__ && (
            <Tap disabled={busy} style={s.demo} onPress={() => submit(true)}>
              <Icon name="search" size={17} />
              <Text style={s.link}>Plakayla sorgula · Demo</Text>
            </Tap>
          )}
        </>
      )}
    </>
  );
}
const s = StyleSheet.create({
  page: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: '#EAF0F7',
  },
  shell: {
    width: '100%',
    maxWidth: 445,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: 'white',
    shadowColor: colors.text,
    shadowRadius: 38,
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.11,
    elevation: 4,
  },
  wide: { maxWidth: 1050, flexDirection: 'row' },
  compact: { paddingTop: 22, paddingHorizontal: 22 },
  form: { padding: 20, justifyContent: 'center' },
  desktop: { width: '49%', paddingHorizontal: 40, paddingVertical: 32, minHeight: 550 },
  step: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38 },
  eyebrow: { color: colors.greenDark, fontWeight: '800', letterSpacing: 1.4, fontSize: 11 },
  title: { fontSize: 31, fontWeight: '800', letterSpacing: -1.2, color: colors.text, marginTop: 6 },
  hint: { fontSize: 15, lineHeight: 21, color: colors.muted, marginTop: 6, marginBottom: 19 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 18,
    paddingVertical: 21,
    paddingHorizontal: 16,
    marginVertical: 6,
    borderWidth: 1,
  },
  customer: { backgroundColor: '#E8FAF5', borderColor: '#9EDFD1' },
  operator: { backgroundColor: colors.text, borderColor: colors.text },
  tile: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  heading: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4, color: colors.text },
  copy: { color: '#3D5B64', marginTop: 6, fontSize: 14, lineHeight: 20 },
  site: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 13,
  },
  active: { backgroundColor: '#ECFCF8', borderColor: colors.green },
  radio: {
    height: 20,
    width: 20,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#A6B5C6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: colors.green, borderColor: colors.green },
  name: { fontWeight: '700', fontSize: 14, color: colors.text, flex: 1 },
  count: { color: colors.greenDark, fontSize: 12 },
  label: { fontWeight: '600', color: colors.text, marginBottom: 6 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    minHeight: 48,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 15,
  },
  focus: { borderColor: colors.green },
  input: { flex: 1, minWidth: 0, paddingVertical: 12, fontSize: 16, color: colors.text },
  error: { color: colors.red, marginBottom: 10 },
  signup: { minHeight: 45, alignItems: 'center', justifyContent: 'center' },
  demo: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderColor: colors.line,
    minHeight: 43,
  },
  link: { color: colors.greenDark, fontWeight: '700' },
});
