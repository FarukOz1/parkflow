import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { colors } from '../theme';
import { formatDuration, formatMoney, formatTime } from '../format';
import { Button } from './ui';
import { Checkout } from './Checkout';
import { c, Notice } from './Customer';
import { Icon, Tap } from './Design';

/** @typedef {{id:number,plate:string,state:string,space:null|{id:string,levelId:string,code:string,zone:string},
 * entryTime:string,parkedTime:string|null,durationMinutes:number,estimatedFee:number|null,currency:string,
 * nextFee:number|null,nextFeeAt:string|null,sandbox:boolean,payment?:{status:string,reference:string,amount:number}|null,
 * tariff?:import('./TariffCard').Tariff,feeBand?:string}} Visit */

/** @param {{plate:string}} props */
export function Plate({ plate }) {
  return (
    <View style={s.plate}>
      <Text style={s.tr}>TR</Text>
      <Text style={s.letters}>{plate}</Text>
    </View>
  );
}

/** @param {{visit:Visit,openMap:()=>void,refresh:()=>Promise<void>,demo?:boolean,onDetails?:()=>void}} props */
export default function ParkingTicket({ visit: v, openMap, refresh, demo = false, onDetails }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const paid = v.payment?.status === 'paid',
    possible = v.state === 'UNCONFIRMED';
  const spot = v.space;
  async function confirm() {
    if (!spot || busy || demo) return;
    setBusy(true);
    setFailed(false);
    try {
      await api.confirm(v.id, spot.id);
      await refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const status = paid
    ? 'Test ödemesi alındı'
    : possible
      ? 'Onay bekliyor'
      : v.state === 'PARKED'
        ? 'Park edildi'
        : 'Giriş yapıldı';
  return (
    <View style={s.ticket}>
      <View style={s.dark}>
        <View style={s.head}>
          <Plate plate={v.plate} />
          <Text style={[s.status, possible && { color: '#FFDA84' }]}>{status}</Text>
        </View>
        {spot ? (
          <View style={s.spot}>
            <View style={s.bay}>
              <Text style={s.caption}>{possible ? 'Olası park yeri' : 'Park yeriniz'}</Text>
              <Text adjustsFontSizeToFit numberOfLines={1} style={s.code}>
                {spot.code}
              </Text>
              <Text style={s.level}>
                Kat {spot.levelId} · Bölge {spot.zone}
              </Text>
            </View>
            <View style={s.fee}>
              <Text style={s.caption}>{paid ? 'Ödenen tutar' : 'Tahmini ücret'}</Text>
              <Text adjustsFontSizeToFit numberOfLines={1} style={s.money}>
                {v.estimatedFee == null ? '—' : formatMoney(v.estimatedFee, v.currency)}
              </Text>
              <Text style={s.time}>{formatDuration(v.durationMinutes)}</Text>
            </View>
          </View>
        ) : (
          <View style={{ gap: 6 }}>
            <Text style={s.waiting}>
              {v.state === 'PARKED' ? 'Park yeri bilgisi yok' : 'Park yeri bekleniyor'}
            </Text>
            <Text style={s.caption}>
              {v.estimatedFee != null
                ? formatMoney(v.estimatedFee, v.currency) + ' · ' + formatDuration(v.durationMinutes)
                : 'Kamera aracınızı eşleştirdiğinde yeriniz burada görünecek.'}
            </Text>
          </View>
        )}
        <View style={s.times}>
          <Text style={s.caption}>Giriş {formatTime(v.entryTime)}</Text>
          {!!v.parkedTime && <Text style={s.caption}>Park {formatTime(v.parkedTime)}</Text>}
        </View>
      </View>
      <View style={s.actions}>
        {possible && !demo && (
          <Button
            onPress={confirm}
            label={busy ? 'Onaylanıyor…' : spot?.code + ' yerini onayla'}
            icon="check"
            disabled={busy || !spot}
          />
        )}
        {failed && <Notice text="Park yeri onaylanamadı. Tekrar deneyin." />}
        {!!spot && (
          <Button
            icon="map"
            label="Aracıma git · 3D"
            onPress={openMap}
            kind={possible ? 'secondary' : 'primary'}
          />
        )}
        {v.nextFeeAt != null && v.nextFee != null && !paid && (
          <View style={c.line}>
            <Icon name="card" size={18} color={colors.muted} />
            <Text style={[c.muted, { flex: 1 }]}>Sonraki ücret · {formatTime(v.nextFeeAt)}</Text>
            <Text style={c.strong}>{formatMoney(v.nextFee, v.currency)}</Text>
          </View>
        )}
        {onDetails ? (
          <Tap onPress={onDetails} style={s.more}>
            <Text style={c.action}>
              {v.sandbox && v.state === 'PARKED' && !paid ? 'Ücret ve test ödemesi' : 'Park ayrıntıları'}
            </Text>
            <Icon name="arrow" size={17} />
          </Tap>
        ) : (
          <Checkout key={v.id} visit={v} refresh={refresh} />
        )}
        {!v.parkedTime && <Text style={c.muted}>Ücret, aracınız park ettiğinde başlar.</Text>}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  ticket: {
    backgroundColor: 'white',
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#DFE8F0',
  },
  dark: { backgroundColor: colors.text, padding: 20, gap: 20 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  plate: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    borderRadius: 7,
    overflow: 'hidden',
    borderColor: '#BFCBDD',
    borderWidth: 1,
    backgroundColor: 'white',
  },
  letters: { fontSize: 17, letterSpacing: 0.9, fontWeight: '800', paddingHorizontal: 10, color: colors.text },
  tr: {
    fontSize: 10,
    fontWeight: '800',
    color: 'white',
    backgroundColor: '#1849A4',
    paddingHorizontal: 5,
    lineHeight: 31,
  },
  status: { color: colors.mint, fontSize: 13, fontWeight: '700' },
  spot: { flexDirection: 'row', alignItems: 'flex-start' },
  bay: { flex: 1, gap: 3 },
  fee: { flex: 1, alignItems: 'flex-end', gap: 3 },
  money: {
    color: 'white',
    fontWeight: '800',
    fontSize: 27,
    lineHeight: 49,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  caption: { fontSize: 14, color: '#C6D6E9', fontVariant: ['tabular-nums'] },
  level: { fontWeight: '600', fontSize: 14, color: 'white' },
  code: { fontSize: 43, color: colors.mint, fontWeight: '800', lineHeight: 49, letterSpacing: -1 },
  time: { fontSize: 14, color: 'white', fontWeight: '600', fontVariant: ['tabular-nums'] },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: '#35506D',
    paddingTop: 14,
  },
  waiting: { fontSize: 22, fontWeight: '800', color: 'white' },
  actions: { padding: 16, gap: 12 },
  more: { alignItems: 'center', justifyContent: 'space-between', minHeight: 44, flexDirection: 'row' },
});
