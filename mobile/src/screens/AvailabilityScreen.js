import { api } from '../api/client';
import { usePolling } from '../hooks/usePolling';
import { CustomerPage, Columns, Notice } from '../components/Customer';
import Capacity from '../components/Capacity';
import TariffCard from '../components/TariffCard';
import CityLink from '../components/CityLink';

/** @param {{go:typeof import('../navigation').go}} props */
export default function AvailabilityScreen({ go }) {
  const { data, error, refresh } = usePolling(api.tariff, 60000);
  return (
    <CustomerPage title="Kat dolulukları">
      <Columns
        left={
          <>
            <Capacity expanded openMap={(id) => go('map', { levelId: id, mode: 'drive' })} />
            <CityLink compact />
          </>
        }
        right={
          error ? (
            <Notice text="Tarife yüklenemedi." retry={refresh} />
          ) : (
            <TariffCard tariff={data} currentBand={null} />
          )
        }
      />
    </CustomerPage>
  );
}
