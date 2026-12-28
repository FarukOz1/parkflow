import { useEffect, useRef } from 'react';

/** @param {{url:string,packet:string,onMessage:(raw:string)=>void}} props */
export default function Viewport({ url, packet, onMessage }) {
  const frame = useRef(/** @type {HTMLIFrameElement|null} */ (null));
  const ready = useRef(false);
  const origin = new URL(url).origin;
  useEffect(() => {
    const target = frame.current?.contentWindow;
    const send = () => target?.postMessage(packet, origin);
    /** @param {MessageEvent} event */
    const receive = (event) => {
      if (event.origin !== origin || event.source !== target || typeof event.data !== 'string') return;
      onMessage(event.data);
      if (event.data.includes('"ready"')) {
        ready.current = true;
        send();
      }
    };
    window.addEventListener('message', receive);
    if (ready.current) send();
    return () => window.removeEventListener('message', receive);
  }, [origin, packet, onMessage]);
  return (
    <iframe
      title="ParkFlow 3D"
      ref={frame}
      onLoad={() => {
        ready.current = true;
        frame.current?.contentWindow?.postMessage(packet, origin);
      }}
      src={url}
      style={{ border: 0, width: '100%', height: '100%' }}
    />
  );
}
