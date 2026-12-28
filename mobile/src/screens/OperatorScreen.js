import OperatorReport from '../components/OperatorReport';
import { Tap, Icon, Brand, SignOut, Reveal } from '../components/Design';
import { router, useLocalSearchParams } from 'expo-router';
import { Garage } from '../components/OperatorArt';
import { VehicleList } from '../components/OperatorVehicles';
import { useRef, useState } from 'react';
import { Keyboard, useWindowDimensions, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, currentSite } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { Bar, Card, ErrorNote } from '../components/ui';
import PhotoPanel from '../components/PhotoPanel';
import EntryCameraCard from '../components/EntryCameraCard';
import SpaceCameraCard from '../components/SpaceCameraCard';
import ManualControlCard from '../components/ManualControlCard';
import LotMapCard from '../components/LotMapCard';
import { bandName, levelName, formatTime } from '../format';
import { colors, space } from '../theme';

/** @typedef {import('../components/LotMapCard').LotBay} Bay */
/** @typedef {{totalSpaces:number,freeSpaces:number,occupancyRate:number,sessions:{entered:number,parked:number,unconfirmed:number},levels:{id:string,name:string,totalSpaces:number,freeSpaces:number}[],tariff:{currency:string,first_hour_fee:number,hourly_fee:number,bands?:{label:string,fee:number}[]}}} Overview */
const tabs = /** @type {const} */ ([
  ['desk', 'home', 'Saha'],
  ['vehicles', 'car', 'Araçlar'],
  ['lot', 'map', 'Kat planı'],
  ['cameras', 'camera', 'Kamera'],
  ['reports', 'chart', 'Raporlar'],
]);
/** @typedef {typeof tabs[number][0]} Section */
/** @typedef {import('../components/OperatorVehicles').Visit} Visit */

/** @param {{user:{name:string},onSignOut:()=>void}} props */
export default function OperatorScreen({ user, onSignOut }) {
  const { tab } = useLocalSearchParams();
  const section = tabs.find(([id]) => id === tab)?.[0] ?? 'desk';
  const scroll = useRef(/** @type {import('react').ComponentRef<typeof ScrollView>|null} */ (null));
  const { width } = useWindowDimensions();
  const desktop = width >= 920;
  const [editId, setEditId] = useState(0);
  const [manual, setManual] = useState(false);
  const [plate, setPlate] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [waiting, setWaiting] = useState(false);
  const { data: overview, error, refresh: refreshOverview } = usePolling(api.operator.overview, 3000);
  const { data: floors, refresh: refreshMap, error: mapError } = usePolling(api.operator.map, 3000);
  const {
    data: visits,
    refresh: refreshVisits,
    error: visitError,
  } = usePolling(() => api.operator.sessions(null), 3000);
  const o = /** @type {Overview|null} */ (overview);
  const map = /** @type {{id:string,freeSpaces:number,spaces:Bay[]}[]|null} */ (floors);
  const sessions = /** @type {Visit[]|null} */ (visits);
  const freeSpaces = (map ?? []).flatMap((l) => l.spaces.filter((b) => b.status === 'free').map((b) => b.id));
  const refreshAll = () => {
    refreshMap();
    refreshVisits();
    refreshOverview();
  };
  /** @param {Section} next */
  function navigate(next, onlyWaiting = false) {
    Keyboard.dismiss();
    setWaiting(onlyWaiting);
    if (next !== section) router.setParams({ tab: next });
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  /** @param {string} value @param {string} [space] */
  function edit(value, space = '') {
    setEditId((id) => id + 1);
    setPlate(value);
    setSpaceId(space);
    setManual(true);
    navigate('desk');
  }
  const pickSpace = (/** @type {Bay} */ bay) => edit(bay.plate ?? '', bay.id);
  const desk = section === 'desk';
  const tight = width < 360;
  const listProps = { sessions, error: visitError, edit, refresh: refreshVisits };
  return (
    <View style={styles.shell}>
      <ScrollView
        ref={scroll}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.pad,
          tight && { paddingHorizontal: 11 },
          desktop && { paddingHorizontal: 28 },
        ]}
      >
        <View style={styles.header}>
          <Brand />
          {!tight && <Text style={styles.role}>Operatör</Text>}
          <View style={{ flex: 1 }} />
          {width >= 570 && <Text style={styles.muted}>{user.name}</Text>}
          <SignOut onPress={onSignOut} />
        </View>
        <ErrorNote error={error} />
        <View style={[!desk && { display: 'none' }, desktop && styles.columns]}>
          <View style={desktop && styles.column}>
            <View style={[styles.hero, manual && !desktop && { paddingBottom: 2 }]}>
              <View style={styles.site}>
                <Icon name="pin" color={colors.mint} size={18} />
                <Text style={styles.siteName} numberOfLines={2}>
                  {currentSite().name}
                </Text>
                <View style={styles.badge}>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: error ? '#FFD37C' : o ? colors.mint : colors.line },
                    ]}
                  />
                  <Text style={[styles.live, error && { color: '#FFD37C' }]}>
                    {error ? 'Bağlantı yok' : o ? 'Canlı' : 'Yükleniyor'}
                  </Text>
                </View>
              </View>
              {manual && !desktop ? (
                <Tap onPress={() => navigate('lot')} style={styles.quickPlan}>
                  <Text style={styles.live}>{o?.freeSpaces ?? '—'} boş yer · Kat planı</Text>
                  <Icon name="arrow" color={colors.mint} size={17} />
                </Tap>
              ) : (
                <>
                  <Tap
                    style={[styles.summary, desktop && { minHeight: 166 }]}
                    accessibilityLabel="Boş yerler ve kat planı"
                    onPress={() => navigate('lot')}
                  >
                    <View style={styles.art} pointerEvents="none">
                      <Garage />
                    </View>
                    <View style={{ alignItems: 'flex-start' }}>
                      <Text style={styles.hint}>Boş park yeri</Text>
                      <View style={styles.countLine}>
                        <Text style={[styles.count, tight && { fontSize: 41 }]}>{o?.freeSpaces ?? '—'}</Text>
                        <Text style={styles.total}>/ {o?.totalSpaces ?? '—'}</Text>
                      </View>
                      <View style={styles.planLink}>
                        <Text style={styles.live}>Kat planı</Text>
                        <Icon name="arrow" size={16} color={colors.mint} />
                      </View>
                    </View>
                  </Tap>
                  <View style={styles.kpis}>
                    <Metric
                      value={o ? '%' + Math.round(o.occupancyRate * 100) : '—'}
                      label="Doluluk"
                      onPress={() => navigate('lot')}
                    />
                    <Metric
                      value={o ? o.sessions.entered + o.sessions.parked + o.sessions.unconfirmed : '—'}
                      label="İçeride"
                      onPress={() => navigate('vehicles')}
                    />
                    <Metric
                      value={o?.sessions.unconfirmed ?? '—'}
                      label="Onay bekliyor"
                      warn={!!o?.sessions.unconfirmed}
                      onPress={() => navigate('vehicles', true)}
                    />
                  </View>
                </>
              )}
            </View>

            <View style={styles.switcher} accessibilityRole="tablist">
              {[false, true].map((isManual) => (
                <Tap
                  key={String(isManual)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: manual === isManual }}
                  onPress={() => {
                    Keyboard.dismiss();
                    setManual(isManual);
                  }}
                  style={[styles.mode, manual === isManual && styles.modeOn]}
                >
                  <Icon
                    name={isManual ? 'transfer' : 'camera'}
                    size={19}
                    color={manual === isManual ? colors.greenDark : colors.muted}
                  />
                  <Text style={[styles.modeText, manual === isManual && { color: colors.greenDark }]}>
                    {isManual ? 'Giriş-çıkış' : 'Fotoğraf'}
                  </Text>
                </Tap>
              ))}
            </View>
            <View style={manual && { display: 'none' }}>
              <PhotoPanel freeSpaces={freeSpaces} onChanged={refreshAll} onManual={edit} />
            </View>
            {manual && (
              <ManualControlCard
                key={editId}
                {...{ freeSpaces, plate, setPlate, spaceId, setSpaceId }}
                onChanged={refreshAll}
              />
            )}
          </View>
          <View style={desktop && styles.column}>
            {desk && <VehicleList {...listProps} compact={!desktop} onAll={() => navigate('vehicles')} />}
          </View>
        </View>
        {!desk && (
          <Reveal key={section}>
            <View style={styles.context}>
              <Text style={styles.title}>
                {section === 'cameras' ? 'Kameralar' : tabs.find(([id]) => id === section)?.[2]}
              </Text>
              <Text style={[styles.muted, { flexShrink: 1, textAlign: 'right' }]}>{currentSite().name}</Text>
            </View>
            {section === 'vehicles' && (
              <VehicleList key={String(waiting)} {...listProps} initialWaiting={waiting} />
            )}
            {section === 'reports' && <OperatorReport />}
            {section === 'lot' && <ErrorNote error={mapError} />}
            {section === 'lot' && (
              <>
                <LotMapCard visits={sessions} map={map} onPick={pickSpace} selected={spaceId.toUpperCase()} />
                <Card>
                  {o?.levels.map((l) => (
                    <View key={l.id} style={{ marginBottom: space(3) }}>
                      <View style={styles.between}>
                        <Text style={styles.strong}>{levelName(l.name)}</Text>
                        <Text style={styles.muted}>
                          {l.freeSpaces} boş / {l.totalSpaces}
                        </Text>
                      </View>
                      <Bar value={l.totalSpaces ? l.freeSpaces / l.totalSpaces : 0} />
                    </View>
                  ))}
                  {o && (
                    <Text style={styles.muted}>
                      Park tarifesi{' '}
                      {o.tariff.bands
                        ? o.tariff.bands.map((b) => `${bandName(b.label)} ₺${b.fee}`).join(' · ')
                        : `₺${o.tariff.first_hour_fee} ilk saat, ₺${o.tariff.hourly_fee} sonraki her saat`}
                    </Text>
                  )}
                </Card>
              </>
            )}

            {section === 'cameras' && <Cameras freeSpaces={freeSpaces} onChanged={refreshAll} />}
          </Reveal>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tabs.map(([id, icon, label]) => {
            const active = id === section;
            return (
              <Tap
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => navigate(id)}
                style={[styles.tab, desktop && { flexDirection: 'row', gap: 9 }]}
              >
                <View style={[styles.tabIcon, active && styles.on]}>
                  <Icon name={icon} size={21} color={active ? colors.greenDark : colors.muted} />
                </View>
                <Text
                  style={[
                    styles.tabText,
                    desktop && { fontSize: 15 },
                    active && { color: colors.greenDark, fontWeight: '800' },
                  ]}
                >
                  {label}
                </Text>
              </Tap>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** @param {{freeSpaces:string[],onChanged:()=>void}} props */
function Cameras({ freeSpaces, onChanged: refreshAll }) {
  const { data, error } = usePolling(api.operator.events, 3000);
  const events =
    /** @type {{id:number,level:string,code:string,status:string,confidence:number|null,detectedAt:string}[]|null} */ (
      data
    );
  return (
    <>
      <ErrorNote error={error} />
      <EntryCameraCard />
      <SpaceCameraCard freeSpaces={freeSpaces} onChanged={refreshAll} />
      <Text style={styles.section}>Kamera hareketleri</Text>
      <Card>
        {events?.length === 0 && <Text style={styles.muted}>Henüz kamera hareketi yok.</Text>}
        {events?.map((e) => (
          <View key={e.id} style={styles.row}>
            <View
              style={[styles.dot, { backgroundColor: e.status === 'free' ? colors.green : colors.occupied }]}
            />
            <Text style={[styles.strong, { flex: 1 }]}>
              {e.level} · {e.code} → {e.status === 'free' ? 'boş' : 'dolu'}
            </Text>
            <Text style={styles.muted}>
              {e.confidence != null ? `${Math.round(e.confidence * 100)}% · ` : ''}
              {formatTime(e.detectedAt)}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}
/** @param {{value:number|string,label:string,onPress:()=>void,warn?:boolean}} props */
function Metric({ value, label, onPress, warn }) {
  return (
    <Tap style={styles.metric} onPress={onPress}>
      <Text style={[styles.value, warn && { color: '#FFCF79' }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Tap>
  );
}
const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingHorizontal: 16, width: '100%', maxWidth: 1160, alignSelf: 'center', paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 74 },
  role: {
    fontWeight: '700',
    color: colors.greenDark,
    fontSize: 12,
    backgroundColor: colors.greenSoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  context: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 18,
  },
  title: { color: colors.text, fontSize: 25, fontWeight: '800', letterSpacing: -0.7 },
  columns: { flexDirection: 'row', gap: 22 },
  column: { flex: 1, minWidth: 0 },
  hero: { backgroundColor: colors.text, borderRadius: 23, overflow: 'hidden' },
  site: { flexDirection: 'row', alignItems: 'center', gap: 7, marginHorizontal: 16, marginTop: 15 },
  siteName: { flex: 1, fontSize: 16, fontWeight: '700', color: 'white', letterSpacing: -0.25 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#1A3B50',
    borderRadius: 18,
  },
  live: { color: colors.mint, fontWeight: '700', fontSize: 13 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  summary: { minHeight: 135, justifyContent: 'center', paddingLeft: 20, paddingVertical: 12 },
  art: { position: 'absolute', right: 0, top: 3, bottom: 0, width: '59%' },
  countLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  hint: { color: '#C1D5EA', fontWeight: '600', fontSize: 14 },
  count: {
    fontSize: 49,
    letterSpacing: -1.6,
    fontWeight: '800',
    color: colors.mint,
    fontVariant: ['tabular-nums'],
  },
  total: { fontSize: 19, fontWeight: '600', color: '#D5E0F1' },
  planLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  kpis: {
    marginHorizontal: 10,
    borderTopWidth: 1,
    borderColor: '#324567',
    flexDirection: 'row',
    paddingVertical: 11,
  },
  metric: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 47 },
  value: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'], color: 'white' },
  metricLabel: { fontSize: 12, color: '#C6D7EB', textAlign: 'center' },
  quickPlan: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 7, paddingLeft: 18 },
  switcher: {
    flexDirection: 'row',
    backgroundColor: '#DFE8F1',
    borderRadius: 16,
    marginTop: 16,
    padding: 4,
    marginBottom: 12,
  },
  mode: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 44,
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  modeText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  modeOn: {
    backgroundColor: 'white',
    shadowColor: colors.text,
    shadowOpacity: 0.09,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  footer: { borderTopWidth: 1, borderColor: colors.line, backgroundColor: 'white' },
  tabs: { flexDirection: 'row', width: '100%', maxWidth: 1000, alignSelf: 'center' },
  tab: { alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 66, gap: 3 },
  tabIcon: { width: 46, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  on: { backgroundColor: colors.greenSoft },
  tabText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  muted: { color: colors.muted, fontSize: 13 },
  strong: { fontWeight: '700', color: colors.text },
  between: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 7 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  section: { fontSize: 18, color: colors.text, fontWeight: '700', marginBottom: 12 },
});
