import { useState } from 'react';
import { StyleSheet, TextInput, View, Text } from 'react-native';
import { Icon, Tap } from './Design';
import { colors } from '../theme';
import { formatTime, formatMoney, formatDuration } from '../format';
import { Notice } from './Customer';
import { usePolling } from '../hooks/usePolling';
import { api } from '../api/client';
/** @type {Record<string,string>} */
const MATCHED = { plate: 'park kamerası', time: 'zaman tahmini', manual: 'manuel', driver: 'sürücü onayı' };
const STATE = /** @type {Record<string,string>} */ ({
  ENTERED: 'Giriş yaptı',
  UNCONFIRMED: 'Onay bekliyor',
  PARKED: 'Park etti',
  CLOSED: 'Çıkış yaptı',
});
/** @type {Record<string,string>} */
const STATE_COLOR = {
  ENTERED: '#955300',
  UNCONFIRMED: '#955300',
  PARKED: colors.greenDark,
  CLOSED: colors.muted,
};

/** @typedef {{id:number,state:string,plate:string,space:string|null,entryTime:string,parkedTime:string|null,exitTime:string|null,durationMinutes:number|null,paymentStatus:string,estimatedFee:number|null,source:string,matchedBy:string}} Visit */
/** @typedef {{sessions:Visit[]|null,error:string|null,edit:(plate:string,space?:string)=>void,refresh:()=>void}} ListProps */
/** @param {ListProps & {compact?:boolean,initialWaiting?:boolean,onAll?:()=>void}} props */
export function VehicleList({ compact, initialWaiting, onAll, ...props }) {
  const [filter, setFilter] = useState(initialWaiting ? 'waiting' : 'inside');
  const [query, setQuery] = useState('');
  if (compact)
    return (
      <View>
        <View style={s.head}>
          <Text style={s.heading}>Son girişler</Text>
          <Tap style={s.all} onPress={onAll}>
            <Text style={s.link}>Tüm araçlar</Text>
            <Icon name="arrow" size={16} />
          </Tap>
        </View>
        <Rows {...props} compact />
      </View>
    );
  return (
    <View style={s.panel}>
      {!!onAll && (
        <View style={s.head}>
          <Text style={s.heading}>Araçlar</Text>
          <Tap style={s.all} onPress={onAll}>
            <Text style={s.link}>Tümünü gör</Text>
            <Icon name="arrow" size={16} />
          </Tap>
        </View>
      )}
      <View style={s.search}>
        <Icon name="search" color={colors.muted} />
        <TextInput
          accessibilityLabel="Plaka veya park yeri ara"
          placeholder="Plaka veya park yeri ara"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={28}
          returnKeyType="search"
          placeholderTextColor={colors.muted}
          style={s.input}
        />
        {!!query && (
          <Tap accessibilityLabel="Aramayı temizle" style={s.clear} onPress={() => setQuery('')}>
            <Icon name="close" size={18} />
          </Tap>
        )}
      </View>
      <View style={s.filters}>
        {[
          ['inside', 'İçeride'],
          ['waiting', 'Onay bekleyen'],
          ['closed', 'Çıkış yapanlar'],
        ].map(([key, name]) => (
          <Tap
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === key }}
            style={[s.filter, filter === key && s.selected]}
            onPress={() => setFilter(key)}
          >
            <Text style={[s.filterText, filter === key && { color: colors.greenDark }]}>{name}</Text>
          </Tap>
        ))}
      </View>
      {filter === 'closed' ? (
        <Closed query={query} edit={props.edit} />
      ) : (
        <Rows {...props} query={query} waiting={filter === 'waiting'} />
      )}
    </View>
  );
}
/** @param {{query:string,edit:ListProps['edit']}} props */
function Closed({ query, edit }) {
  const { data, error, refresh } = usePolling(() => api.operator.sessions('CLOSED'), 5000);
  return <Rows sessions={data} {...{ error, refresh, edit, query }} closed />;
}
/** @param {string} text */
const clean = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** @param {ListProps & {query?:string,compact?:boolean,waiting?:boolean,closed?:boolean}} props */
function Rows({ sessions, error, edit, refresh, query = '', waiting, compact, closed }) {
  const [limit, setLimit] = useState(20);
  if (error) return <Notice text="Araç listesi alınamadı." retry={refresh} />;
  if (!sessions) return <Notice text="Araçlar yükleniyor…" />;
  const needle = clean(query);
  const rows = sessions.filter(
    (v) =>
      (!waiting || v.state === 'UNCONFIRMED') &&
      (!needle || clean(v.plate).includes(needle) || clean(v.space || '').includes(needle)),
  );
  const max = compact ? 3 : limit;
  return (
    <View style={compact && s.panel}>
      {!rows.length && (
        <View style={s.empty}>
          <Icon name={query ? 'search' : waiting ? 'check' : 'car'} size={23} />
          <Text style={s.hint}>
            {query
              ? 'Bu aramayla eşleşen araç yok.'
              : waiting
                ? 'Onay bekleyen araç yok.'
                : closed
                  ? 'Henüz çıkış kaydı yok.'
                  : 'İçeride kayıtlı araç yok.'}
          </Text>
        </View>
      )}
      {rows.slice(0, max).map((v) => {
        const status = STATE[v.state] ?? v.state;
        const fee =
          v.estimatedFee == null
            ? ''
            : (v.paymentStatus === 'paid' ? 'Ödendi · ' : v.exitTime ? '' : 'Tahm. ') +
              formatMoney(v.estimatedFee);
        const content = (
          <View style={[s.vehicle, compact && { borderTopWidth: 0 }]}>
            <View style={s.line}>
              <View style={s.plate}>
                <Text style={s.country}>TR</Text>
                <Text style={s.letters}>{v.plate}</Text>
              </View>
              <View style={s.status}>
                <View style={[s.dot, { backgroundColor: STATE_COLOR[v.state] }]} />
                <Text style={[s.note, { color: STATE_COLOR[v.state], fontWeight: '700' }]}>{status}</Text>
              </View>
            </View>
            <View style={s.line}>
              <Text style={s.place}>{v.space ?? (closed ? 'Yer kaydı yok' : 'Yer bekliyor')}</Text>
              <Text style={s.note}>Giriş {formatTime(v.entryTime)}</Text>
              {!!fee && <Text style={s.price}>{fee}</Text>}
            </View>
            {!compact && (
              <>
                <Text style={s.note}>
                  {[
                    new Date(v.entryTime).toLocaleDateString('tr-TR'),
                    v.parkedTime && 'Park ' + formatTime(v.parkedTime),
                    v.exitTime && 'Çıkış ' + formatTime(v.exitTime),
                    v.durationMinutes != null && formatDuration(v.durationMinutes),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text style={s.note}>
                  {[
                    v.source === 'manual'
                      ? 'Manuel giriş'
                      : v.source === 'upload'
                        ? 'Fotoğraflı giriş'
                        : 'Giriş kamerası',
                    v.matchedBy && 'Eşleşme · ' + (MATCHED[v.matchedBy] ?? v.matchedBy),
                  ]
                    .filter(Boolean)
                    .join('   ')}
                </Text>
              </>
            )}
            {v.paymentStatus === 'declined' && <Text style={s.failed}>Ödeme reddedildi</Text>}
          </View>
        );
        return closed ? (
          <View key={v.id}>{content}</View>
        ) : (
          <Tap
            key={v.id}
            accessibilityHint="Giriş ve çıkış formunu açar"
            accessibilityLabel={
              v.plate + ' işlemleri, ' + status + ', ' + (v.space ?? 'yer bekliyor') + ', ' + fee
            }
            onPress={() => edit(v.plate, v.space?.replace(' · ', '-'))}
            style={[s.activeRow, compact && s.compactRow]}
          >
            {content}
            <Icon name="right" size={17} color={colors.muted} />
          </Tap>
        );
      })}
      {!compact && rows.length > limit && (
        <Tap style={s.all} onPress={() => setLimit(limit + 20)}>
          <Text style={s.link}>Daha fazla göster</Text>
        </Tap>
      )}
      {!compact && sessions.length >= 500 && (
        <Text style={s.note}>En son giriş yapan 500 araçta arama yapılıyor.</Text>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  panel: {
    backgroundColor: 'white',
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 5,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 49 },
  heading: { fontSize: 19, fontWeight: '800', letterSpacing: -0.5, color: colors.text },
  all: { flexDirection: 'row', justifyContent: 'center', gap: 6, alignItems: 'center', minHeight: 44 },
  link: { color: colors.greenDark, fontWeight: '700', fontSize: 13 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderRadius: 13,
    paddingLeft: 12,
    marginTop: 8,
  },
  input: { flex: 1, minWidth: 0, fontSize: 15, paddingHorizontal: 9, color: colors.text, minHeight: 47 },
  clear: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  filters: { flexDirection: 'row', marginTop: 7 },
  filter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderBottomWidth: 3,
    borderColor: 'transparent',
  },
  selected: { borderColor: colors.green },
  filterText: { textAlign: 'center', fontSize: 13, fontWeight: '700', color: colors.muted },
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  compactRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  vehicle: {
    flexGrow: 1,
    flexShrink: 1,
    gap: 9,
    paddingVertical: 15,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 6,
    columnGap: 8,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  plate: {
    flexDirection: 'row',
    overflow: 'hidden',
    alignItems: 'center',
    borderColor: '#C7D5E7',
    borderWidth: 1,
    borderRadius: 6,
  },
  country: {
    color: 'white',
    fontSize: 9,
    fontWeight: '700',
    backgroundColor: '#2250A6',
    paddingHorizontal: 4,
    lineHeight: 26,
  },
  letters: { fontSize: 14, fontWeight: '800', letterSpacing: 0.65, paddingHorizontal: 7, color: colors.text },
  place: { fontWeight: '700', fontSize: 13, color: colors.text },
  price: { fontVariant: ['tabular-nums'], fontWeight: '700', color: colors.text, fontSize: 13 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  failed: { fontSize: 13, color: colors.red, fontWeight: '600' },
  empty: { paddingVertical: 24, gap: 9, alignItems: 'center' },
  hint: { fontSize: 14, color: colors.muted },
});
