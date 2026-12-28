import { Icon, Tap } from '../components/Design';
import { ExitGate } from './Checkout';
// Manual system on the operator panel: when a camera is broken or a plate cannot
// be read, staff register entries, exits and spaces by hand. Every action is
// stored with the operator's name (operator_actions table).
import { useState } from 'react';
import { ScrollView, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Card } from './ui';
import { formatTime, formatMoney } from '../format';
import { colors, radius, space } from '../theme';

const actionNames = /** @type {Record<string,string>} */ ({
  entry: 'Giriş',
  park: 'Park',
  exit: 'Çıkış',
  photo: 'Fotoğraf',
  'gate-open': 'Bariyer',
  'gate-pass': 'Geçiş',
  'space-status': 'Yer durumu',
});
/** @param {{freeSpaces:string[],plate:string, setPlate:(p:string)=>void, spaceId:string, setSpaceId:(s:string)=>void, onChanged:()=>void}} props */
export default function ManualControlCard({ freeSpaces, plate, setPlate, spaceId, setSpaceId, onChanged }) {
  const [msg, setMsg] = useState(/** @type {null|{ok:boolean,text:string}} */ (null));
  const [showSpaces, setShowSpaces] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: log, refresh } = usePolling(api.operator.actions, 5000);

  const actions =
    /** @type {{id:number,at:string,action:string,plate:string,spaceId:string,by:string}[]|null} */ (log);
  /** @param {()=>Promise<Parameters<typeof describe>[0]>} fn */
  async function run(fn) {
    Keyboard.dismiss();
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: '✓ ' + describe(r) });
      await refresh();
      onChanged?.();
    } catch (e) {
      const error = e instanceof Error ? e.message : '';
      setMsg({
        ok: false,
        text: error.includes('exit barrier')
          ? 'Bu araç için aşağıdaki çıkış bariyerini kullanın.'
          : error.includes('not inside')
            ? 'Bu plaka için aktif giriş bulunamadı.'
            : error.includes('Turkish format')
              ? 'Geçerli bir plaka girin.'
              : error.includes('unknown space')
                ? 'Park yeri bulunamadı. Kat planından seçim yapın.'
                : 'İşlem tamamlanamadı. Bağlantınızı ve araç kaydını kontrol edin.',
      });
    } finally {
      setBusy(false);
    }
  }

  const sid = spaceId.trim().toUpperCase();
  return (
    <Card style={{ paddingTop: 9, paddingHorizontal: 15 }}>
      <View style={styles.header}>
        <Text style={styles.title}>Araç girişi ve çıkışı</Text>
        <Tap
          accessibilityLabel="Formu temizle"
          disabled={busy}
          style={styles.clear}
          onPress={() => {
            setPlate('');
            setSpaceId('');
            setMsg(null);
            setShowSpaces(false);
          }}
        >
          <Icon name="close" size={15} />
          <Text style={styles.textLink}>Temizle</Text>
        </Tap>
      </View>
      <View style={styles.inputs}>
        <View style={{ flex: 3, gap: 6 }}>
          <Text style={styles.sub}>Plaka</Text>
          <TextInput
            editable={!busy}
            style={styles.input}
            value={plate}
            onChangeText={(value) => {
              setPlate(value.toUpperCase());
              setMsg(null);
            }}
            accessibilityLabel="Plaka"
            placeholder="34 ABC 123"
            placeholderTextColor={colors.muted}
            maxLength={14}
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </View>
        <View style={{ flex: 2, gap: 6 }}>
          <Text style={styles.sub}>Park yeri</Text>
          <TextInput
            editable={!busy}
            style={styles.input}
            value={spaceId}
            onChangeText={(value) => {
              setSpaceId(value.toUpperCase());
              setMsg(null);
            }}
            accessibilityLabel="Park yeri"
            placeholder="B2-A3"
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </View>
      </View>
      <Tap
        accessibilityState={{ expanded: showSpaces }}
        style={styles.choose}
        onPress={() => {
          Keyboard.dismiss();
          setShowSpaces((x) => !x);
        }}
      >
        <Icon name="grid" size={17} />
        <Text style={styles.textLink}>{showSpaces ? 'Yerleri gizle' : 'Boş yerlerden seç'}</Text>
        <View style={{ transform: [{ rotate: showSpaces ? '-90deg' : '90deg' }] }}>
          <Icon name="right" size={16} />
        </View>
      </Tap>
      {showSpaces && (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
        >
          {!freeSpaces.length && <Text style={styles.muted}>Şu an boş yer bulunamadı.</Text>}
          {freeSpaces.map((id) => (
            <Tap
              key={id}
              disabled={busy}
              style={styles.space}
              onPress={() => {
                setSpaceId(id);
                setMsg(null);
                setShowSpaces(false);
              }}
            >
              <Text style={styles.textLink}>{id}</Text>
            </Tap>
          ))}
        </ScrollView>
      )}
      <View style={styles.buttons}>
        <Btn
          label="Giriş"
          disabled={busy || !plate.trim()}
          onPress={() => run(() => api.operator.manualEntry(plate))}
        />
        <Btn
          label="Yer ata"
          disabled={busy || !plate.trim() || !sid}
          onPress={() => run(() => api.operator.manualPark(plate, sid))}
        />
        <Btn
          label="Çıkış"
          disabled={busy || !plate.trim()}
          onPress={() => run(() => api.operator.manualExit(plate))}
        />
      </View>
      <View style={styles.buttons}>
        <Btn
          soft
          label="Dolu işaretle"
          disabled={busy || !sid}
          onPress={() => run(() => api.operator.manualSpace(sid, 'occupied'))}
        />
        <Btn
          soft
          label="Boş işaretle"
          disabled={busy || !sid}
          onPress={() => run(() => api.operator.manualSpace(sid, 'free'))}
        />
      </View>
      {msg && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.msg, { color: msg.ok ? colors.greenDark : colors.red }]}
        >
          {msg.text}
        </Text>
      )}

      <ExitGate
        key={plate}
        plate={plate}
        onChanged={() => {
          refresh();
          onChanged?.();
        }}
      />
      {!!actions?.length && (
        <View style={{ marginTop: space(3) }}>
          <Text style={styles.sub}>İşlem geçmişi</Text>
          {actions.slice(0, 6).map((a) => (
            <View key={a.id} style={styles.row}>
              <View style={styles.summary}>
                <Text style={styles.action}>{actionNames[a.action] ?? a.action}</Text>
                <Text style={styles.time}>{formatTime(a.at)}</Text>
              </View>
              <View style={styles.details}>
                <Text style={styles.detail}>{[a.plate, a.spaceId].filter(Boolean).join(' · ')}</Text>
                <Text style={styles.time}>{a.by}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

/** @param {{status:string,plate?:string,estimatedFee?:number,spaceId?:string,createdSession?:boolean,matched?:{plate:string},closed?:{estimatedFee:number}}} r */
function describe(r) {
  switch (r.status) {
    case 'entered':
      return r.plate + ' için giriş kaydedildi.';
    case 'duplicate':
      return r.plate + ' zaten içeride.';
    case 'parked':
      return (
        r.plate + ' · ' + r.spaceId + (r.createdSession ? ' · Giriş de kaydedildi.' : ' yerine park edildi.')
      );
    case 'exited':
      return (
        r.plate +
        ' için çıkış kaydedildi.' +
        (r.estimatedFee != null ? ' Ücret ' + formatMoney(r.estimatedFee) : '')
      );
    case 'unchanged':
      return 'Yer zaten bu durumda.';
    case 'occupied':
      return r.spaceId + ' dolu.' + (r.matched ? ' Olası araç ' + r.matched.plate : '');
    case 'free':
      return r.spaceId + ' boş.' + (r.closed ? ' Çıkış ücreti ' + formatMoney(r.closed.estimatedFee) : '');
    default:
      return 'İşlem sonucu için araç kayıtlarını kontrol edin.';
  }
}

/** @param {{label:string,onPress:()=>void,disabled:boolean,soft?:boolean}} props */
function Btn({ label, onPress, disabled, soft = false }) {
  return (
    <Tap
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        soft ? styles.btnSoft : styles.btnPrimary,
        label === 'Çıkış' && { backgroundColor: colors.text },
        disabled && { backgroundColor: '#E9EFF5' },
      ]}
    >
      <Text style={[styles.btnText, { color: disabled ? colors.muted : soft ? colors.greenDark : '#fff' }]}>
        {label}
      </Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  clear: { minHeight: 44, alignItems: 'center', flexDirection: 'row', gap: 4 },
  choose: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start' },
  space: {
    paddingHorizontal: 13,
    borderRadius: 11,
    backgroundColor: colors.greenSoft,
    minHeight: 44,
    justifyContent: 'center',
  },
  textLink: { fontSize: 13, color: colors.greenDark, fontWeight: '700' },
  title: { flexShrink: 1, fontSize: 18, fontWeight: '700', color: colors.text },
  sub: { fontWeight: '700', color: colors.text, marginBottom: space(1) },
  muted: { color: colors.muted, marginTop: space(1) },
  inputs: { flexDirection: 'row', gap: space(2), marginTop: space(3) },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space(3),
    paddingVertical: space(3),
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: '#fff',
    minWidth: 0,
  },
  buttons: { flexDirection: 'row', gap: space(2), marginTop: space(2) },
  btn: {
    minHeight: 44,
    paddingHorizontal: 3,
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: space(3),
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: colors.green },
  btnSoft: { backgroundColor: colors.greenSoft },
  btnText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  msg: { marginTop: space(3), fontWeight: '600' },
  row: {
    flexDirection: 'row',
    gap: space(2),
    paddingVertical: space(1.5),
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    alignItems: 'center',
  },
  summary: { width: 80, gap: 3 },
  details: { flex: 1, alignItems: 'flex-end', gap: 3 },
  time: { color: colors.muted, fontSize: 12 },
  action: { fontWeight: '700', color: colors.text, fontSize: 13 },
  detail: { textAlign: 'right', color: colors.text, fontSize: 13, fontWeight: '600' },
});
