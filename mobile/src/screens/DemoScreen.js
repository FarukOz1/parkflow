import { useState } from 'react';
import { Text, View } from 'react-native';
import PlateSearch from '../components/PlateSearch';
import { Button } from '../components/ui';
import { CustomerPage, Columns, Section, Notice, c } from '../components/Customer';
import CityLink from '../components/CityLink';
import Capacity from '../components/Capacity';
import ParkingTicket from '../components/ParkingTicket';
import { LiveMap } from './MapScreen';
import { usePolling } from '../hooks/usePolling';
import { api } from '../api/client';

/** @typedef {{floor:string,walk:boolean}} MapChoice */
/** @param {{onSignOut:()=>void}} props */
export default function DemoScreen({ onSignOut }) {
  const [plate, setPlate] = useState('');
  const [map, setMap] = useState(/** @type {MapChoice|null} */ (null));
  const [input, setInput] = useState('');
  const back = () => setMap(null);
  const openMap = (/** @type {string} */ id) => setMap({ floor: id, walk: false });
  if (plate)
    return (
      <Lookup
        key={plate}
        {...{ plate, map, openMap, back, onSignOut }}
        walk={() => setMap({ walk: true, floor: '' })}
        reset={() => {
          setPlate('');
          setInput('');
        }}
      />
    );
  if (map)
    return (
      <CustomerPage demo wide back={back} onSignOut={onSignOut}>
        <LiveMap initial={map.floor} />
      </CustomerPage>
    );
  return (
    <CustomerPage demo onSignOut={onSignOut}>
      <View style={c.stack}>
        <CityLink />
        <Columns
          left={<PlateSearch {...{ input, setInput, setPlate }} />}
          right={<Capacity openMap={openMap} />}
        />
      </View>
    </CustomerPage>
  );
}
/** @param {{plate:string,map:MapChoice|null,onSignOut:()=>void,back:()=>void,reset:()=>void,walk:()=>void,openMap:(id:string)=>void}} props */
function Lookup({ plate, map, onSignOut, back, reset, walk, openMap }) {
  const { data, error, refresh } = usePolling(() => api.lookupSession(plate));
  const session = /** @type {{session:import('../components/ParkingTicket').Visit|null}|null} */ (data)
    ?.session;
  if (map)
    return (
      <CustomerPage demo wide back={back} onSignOut={onSignOut}>
        {map.walk && (error || !session?.space) ? (
          <Notice text="Aracınızın konumu doğrulanamadı." retry={refresh} />
        ) : (
          <LiveMap initial={map.floor} mine={map.walk ? session?.space?.id : undefined} />
        )}
      </CustomerPage>
    );
  return (
    <CustomerPage demo title="Park bilgilerim" onSignOut={onSignOut}>
      <Columns
        left={
          <>
            {error ? (
              <Notice text="Park kaydı alınamadı." retry={refresh} />
            ) : !data ? (
              <Notice text="Aracınız aranıyor…" />
            ) : session ? (
              <ParkingTicket key={session.id} demo visit={session} openMap={walk} refresh={refresh} />
            ) : (
              <View style={c.panel}>
                <Section glyph="car" title={plate} />
                <Text style={c.strong}>Aktif park kaydı bulunamadı</Text>
                <Text style={c.muted}>Plakanızı ve seçili tesisi kontrol edin veya operatöre danışın.</Text>
              </View>
            )}
            <Button kind="secondary" icon="search" label="Başka plaka sorgula" onPress={reset} />
          </>
        }
        right={
          <>
            <Capacity openMap={openMap} />
            <CityLink compact />
          </>
        }
      />
    </CustomerPage>
  );
}
