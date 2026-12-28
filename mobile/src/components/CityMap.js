/** @param {{url:string,onError:()=>void}} props */
export default function CityMap({ url, onError }) {
  return (
    <iframe
      title="İSPARK haritası"
      src={url}
      onError={onError}
      allow="geolocation"
      style={{ flex: 1, width: '100%', border: 0 }}
    />
  );
}
