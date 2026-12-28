import { useEffect, useRef } from 'react';
import { WebView as Browser } from 'react-native-webview';

// react-native-webview defaults its extra props generic to undefined.
const WebView = /** @type {new (props: import('react-native-webview').WebViewProps) => Browser<{}>} */ (
  Browser
);
/** @param {{url:string,packet:string,onMessage:(raw:string)=>void}} props */
export default function Viewport({ url, packet, onMessage }) {
  const frame = useRef(/** @type {Browser<{}>|null} */ (null));
  useEffect(() => {
    frame.current?.postMessage(packet);
  }, [packet]);
  return (
    <WebView
      ref={frame}
      source={{ uri: url }}
      scrollEnabled={false}
      onMessage={({ nativeEvent: { data } }) => {
        onMessage(data);
        if (data.includes('"ready"')) frame.current?.postMessage(packet);
      }}
      onError={() => onMessage('{"source":"parkflow-scene","type":"unavailable"}')}
      onShouldStartLoadWithRequest={(request) => request.url === url}
    />
  );
}
