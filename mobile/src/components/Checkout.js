import { useEffect, useState } from 'react';
import { useReducedMotion, Reveal } from './Design';
import { Text, View, StyleSheet, Animated, Platform } from 'react-native';
import { api } from '../api/client';
import { Button } from './ui';
import { formatMoney } from '../format';
import { colors } from '../theme';

/** @typedef {{id:number,plate:string,state:string,estimatedFee:number|null,currency:string,sandbox:boolean,
 * payment?:{status:string, reference:string, amount:number}|null}} Payable */
/** @param {{visit:Payable,refresh:()=>Promise<void>}} props */
export function Checkout({ visit, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!visit.sandbox || visit.state !== 'PARKED' || visit.estimatedFee == null) return null;
  const payment = visit.payment;

  /** @param {string} outcome */
  async function submit(outcome) {
    if (visit.estimatedFee == null) return;
    setBusy(true);
    setError('');
    try {
      await api.pay({ sessionId: visit.id, plate: visit.plate, amount: visit.estimatedFee, outcome });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment unavailable');
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  if (payment?.status === 'paid')
    return (
      <Reveal>
        <View style={[styles.box, { backgroundColor: colors.greenSoft }]}>
          <Text style={styles.title}>
            Test ödemesi onaylandı · {formatMoney(payment.amount, visit.currency)}
          </Text>
          <Text>Çıkış bariyerine ilerleyin. Plakanız orada kontrol edilecek.</Text>
          <Text selectable style={styles.note}>
            Makbuz {payment.reference}
          </Text>
        </View>
      </Reveal>
    );
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Ödeme simülasyonu</Text>
      <Text style={styles.note}>Test modundasınız. Kartınızdan para çekilmez.</Text>
      {payment?.status === 'declined' && (
        <Text style={styles.error}>Ödeme reddedildi. Çıkıştan önce tekrar deneyin.</Text>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Button
        icon="card"
        label={'Test ödemesi · ' + formatMoney(visit.estimatedFee, visit.currency)}
        disabled={busy}
        onPress={() => submit('approve')}
      />
      <Button
        kind="secondary"
        label="Reddedilen ödemeyi dene"
        disabled={busy}
        onPress={() => submit('decline')}
      />
    </View>
  );
}

/** @param {{expires:number|null}} props */
function Barrier({ expires }) {
  const [seconds, setSeconds] = useState(0);
  const [lift] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    const toValue = expires ? 1 : 0;
    if (reduced) {
      lift.setValue(toValue);
      return;
    }
    const animation = Animated.timing(lift, {
      toValue,
      duration: 380,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [lift, expires, reduced]);
  useEffect(() => {
    if (!expires) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((expires - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 500);
    return () => clearInterval(interval);
  }, [expires]);
  return (
    <View style={styles.indicator}>
      <View style={styles.gate}>
        <Animated.View
          style={[
            styles.arm,
            {
              transform: [
                { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-65deg'] }) },
              ],
            },
          ]}
        >
          <View style={styles.stripe} />
          <View style={styles.stripe} />
          <View style={styles.stripe} />
        </Animated.View>
        <View style={styles.post} />
      </View>
      <Text style={[styles.title, { flex: 1 }]}>
        {expires ? 'Açık · ' + seconds + ' sn kaldı' : 'Bariyer kapalı'}
      </Text>
    </View>
  );
}

/** @param {{plate:string,onChanged:()=>void}} props */
export function ExitGate({ plate, onChanged }) {
  const [grant, setGrant] = useState(/** @type {null|{ticket:string,plate:string,expires:number}} */ (null));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!grant) return;
    const timer = setTimeout(
      () => {
        setGrant(null);
        setMessage('Geçiş izni sona erdi. Plakayı tekrar kontrol edin.');
      },
      Math.max(0, grant.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [grant]);

  async function advance() {
    setBusy(true);
    setMessage('');
    try {
      if (!grant) setGrant(await api.operator.openGate(plate));
      else {
        const response = await api.operator.passGate(grant);
        setGrant(null);
        setMessage(
          'Geçiş onaylandı · bariyer kapalı · ' +
            formatMoney(response.receipt.amount, response.receipt.currency),
        );
        onChanged();
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Check barrier status');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Çıkış bariyeri · simülasyon</Text>
      <Barrier expires={grant?.expires ?? null} />
      <Text style={styles.note}>
        {grant
          ? grant.plate + ' · Araç geçtikten sonra onaylayın.'
          : plate.trim()
            ? plate.toUpperCase() + ' · Çıkış için ödemeyi kontrol edin.'
            : 'Yukarıya çıkış plakasını girin.'}
      </Text>
      <Button
        icon={grant ? 'check' : 'arrow'}
        disabled={busy || !plate.trim()}
        label={grant ? 'Geçişi onayla' : 'Ödemeyi kontrol et ve aç'}
        onPress={advance}
      />
      {!!message && (
        <Reveal key={message}>
          <Text accessibilityLiveRegion="polite" style={styles.title}>
            {message}
          </Text>
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  indicator: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  gate: { width: 62, height: 68, justifyContent: 'flex-end' },
  post: { width: 12, height: 24, backgroundColor: colors.text, borderRadius: 3 },
  arm: {
    position: 'absolute',
    left: 6,
    bottom: 17,
    width: 52,
    height: 7,
    backgroundColor: 'white',
    flexDirection: 'row',
    gap: 8,
    transformOrigin: 'left center',
    overflow: 'hidden',
    borderRadius: 2,
  },
  stripe: { width: 10, height: 7, backgroundColor: colors.red, transform: [{ skewX: '-20deg' }] },
  box: { marginVertical: 12, padding: 12, gap: 9, borderRadius: 14, backgroundColor: colors.bg },
  title: { color: colors.greenDark, fontWeight: '700', fontSize: 16 },
  note: { color: colors.muted, fontSize: 13 },
  error: { color: colors.red },
});
