import { Linking } from 'react-native';
import { WebView as Browser } from 'react-native-webview';
const WebView = /** @type {new (props: import('react-native-webview').WebViewProps) => Browser<{}>} */ (
  Browser
);

// Only a deliberate directions or data-source link may leave the embedded map.
/** @param {string} target */
function openLink(target) {
  if (
    target.startsWith('https://www.google.com/maps/dir/?') ||
    target === 'https://api.ibb.gov.tr/ispark/Park'
  ) {
    Linking.openURL(target).catch(() => {});
  }
}

/** @param {{url:string,onError:()=>void}} props */
export default function CityMap({ url, onError }) {
  return (
    <WebView
      source={{ uri: url }}
      style={{ flex: 1 }}
      geolocationEnabled
      onError={onError}
      onHttpError={({ nativeEvent }) => {
        if (nativeEvent.url === url) onError();
      }}
      onOpenWindow={({ nativeEvent }) => openLink(nativeEvent.targetUrl)}
      onShouldStartLoadWithRequest={(request) => {
        if (request.url === url || request.url === 'about:blank') return true;
        openLink(request.url);
        return false;
      }}
    />
  );
}
