import { memo } from 'react';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

// Decorative illustration, kept separate from the interactive, live floor plan.
export const Garage = memo(function Garage() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 260 155">
      <Defs>
        <LinearGradient id="lotRoof" x1="0" y1="0" x2="0.9" y2="1">
          <Stop stopColor="#B1D6FA" />
          <Stop offset="1" stopColor="#507DB0" />
        </LinearGradient>
        <LinearGradient id="lotSide" x1="0" y1="0" x2="1" y2="0">
          <Stop stopColor="#30507E" />
          <Stop offset="1" stopColor="#192F53" />
        </LinearGradient>
        <LinearGradient id="lotP" x1="0" y1="0" x2="1" y2="1">
          <Stop stopColor="#A2FFED" />
          <Stop offset="1" stopColor="#0ABBA1" />
        </LinearGradient>
      </Defs>
      <G stroke="#43749F" strokeWidth=".8" opacity=".4" fill="none">
        <Path d="M0 75L177 9 260 40M260 30L180 0M10 113L171 53 260 86M15 137L260 45M96 155L260 94M42 42L260 124M20 65L260 155M132 8L260 56M5 111L123 155" />
      </G>
      <Path fill="#081A35" d="M14 106L148 55 258 96 125 149Z" />
      <Path fill="#304F75" d="M13 100L148 49 258 90 125 142Z" />
      <Path stroke="#BAE2FA" strokeWidth="1.5" strokeDasharray="7 6" d="M21 101L126 141M130 138L254 90" />
      <Path fill="#091D38" d="M48 88L137 54 236 91 145 128Z" />
      {[33, 0].map((y) => (
        <G key={y} transform={'translate(0 ' + y + ')'}>
          <Path d="M56 56L145 89 228 58V36L140 20Z" fill="#0A1B36" />
          <Path d="M56 49L145 82V96L56 63Z" fill="#4E74A1" />
          <Path d="M145 82L228 51V65L145 96Z" fill="url(#lotSide)" />
          <Path d="M56 51L145 84 228 53" fill="none" stroke="#ABCFFF" strokeWidth="2" />
          <Path d="M56 29L140 1 228 31V40L145 72 56 39Z" fill="#5B80AB" />
          <Path d="M56 29L139 0 228 31 145 62Z" fill="url(#lotRoof)" />
          <Path d="M145 62L228 31V40L145 72Z" fill="#33517B" />
          <Path d="M56 30L145 63 228 32" stroke="#D0E8FF" strokeWidth="2.2" fill="none" />
          <Path d="M56 39L145 72 228 40" fill="none" stroke="#5EF2DA" strokeWidth="2.2" />
          {[0, 1, 2, 3].map((i) => (
            <G key={i}>
              <Path
                d="M0 0v13l5 2V2z"
                fill="#98B5DA"
                transform={'translate(' + (56 + i * 28) + ' ' + (40 + i * 10.5) + ')'}
              />
              <Path
                d="M0 0v13l4 -2V-2z"
                fill="#577BAC"
                transform={'translate(' + (145 + i * 26) + ' ' + (73 - i * 10) + ')'}
              />
            </G>
          ))}
          {[0, 1, 2].map((i) => (
            <G key={i} transform={'translate(' + (65 + i * 28) + ' ' + (48 + i * 10.5) + ') skewY(20)'}>
              <Path d="M0 5V2L4 -2H14L18 2V5Z" fill={['#59CFC2', '#6991BB', '#F2BA65'][(i + y / 3) % 3]} />
              <Path d="M4 1L6 -1H13L15 1Z" fill="#193451" />
              <Path d="M2 3h3M13 3h3" stroke="#FFF6CB" strokeWidth="1.5" />
            </G>
          ))}
          <Path d="M154 81l13 -5m14 -5l12 -4m14 -5l12 -5" stroke="#FADE99" strokeWidth="1.7" />
        </G>
      ))}
      <Path fill="#41628D" d="M74 29L140 6 210 31 145 55Z" />
      <Path
        fill="none"
        stroke="#98B9DA"
        strokeWidth="1.3"
        d="M81 30l24 9 15-6m-27 1 15-6m-3-10 26 10m-7-17 25 10m21-3-20 7m33-2-19 7m30-3-19 7m17 3-24-9m10 14-24-9m9 14-24-9m12 14-25-9"
      />
      <Path d="M73 67L107 80V114L73 101Z" fill="#7A98C0" />
      <Path d="M78 78L102 87V112L78 103Z" fill="#081B35" />
      <Path d="M76 103V75L104 86V114" stroke="#63EAD5" strokeWidth="3" fill="none" />
      <Path d="M79 103L100 111 77 120 54 112Z" fill="#607BA1" />
      <Path d="M66 111L83 105M76 105H84L82 109" fill="none" stroke="white" strokeWidth="1.5" />
      <Path d="M37 79V46" stroke="#688CB8" strokeWidth="5" />
      <Rect x="11" y="14" width="52" height="52" rx="13" fill="#098F87" />
      <Rect
        x="8"
        y="10"
        width="52"
        height="52"
        rx="13"
        fill="url(#lotP)"
        stroke="#ADFFF1"
        strokeWidth="1.6"
      />
      <Path
        fill="#0D2A47"
        fillRule="evenodd"
        d="M23 20H36C53 20 53 43 36 43H31V52H23ZM31 27V36H36C42 36 42 27 36 27Z"
      />
      {[
        [22, 99],
        [226, 105],
        [244, 98],
      ].map(([x, y]) => (
        <G key={x} transform={'translate(' + x + ' ' + y + ')'}>
          <Ellipse rx="12" ry="4" fill="#112E44" />
          <Path d="M0 -18v18" stroke="#78B1AD" strokeWidth="3" />
          <Ellipse cy="-19" rx="9" ry="15" fill="#008E88" />
          <Ellipse cx="-3" cy="-22" rx="6" ry="11" fill="#47D5AF" />
        </G>
      ))}
      <G transform="translate(150 115) skewY(-19)">
        <Rect y="2" width="59" height="4" fill="#F3FAFF" />
        <Path stroke="#F77660" strokeWidth="4" d="M6 4h8m8 0h8m8 0h8" />
        <Rect x="54" width="9" height="22" rx="2" fill="#FFBC59" />
        <Rect x="56" y="3" width="5" height="5" rx="1" fill="#132644" />
      </G>
    </Svg>
  );
});

/** @param {{park:boolean}} props */
export function PhotoGuide({ park }) {
  return (
    <Svg viewBox="0 0 160 82" width="100%" height="100%">
      {park ? (
        <G>
          <Path d="M18 73L44 16H115L142 73" fill="#DCE9FB" stroke="#83A6D7" strokeWidth="2" />
          <Path d="M53 20h55M29 71l22-47m80 47-22-47" stroke="#FFF" strokeWidth="3" />
          <Rect x="113" y="6" width="27" height="27" rx="6" fill="#285FAF" />
          <Path d="M123 27V13H128A4.5 4.5 0 1 1 128 22H123" fill="none" stroke="white" strokeWidth="3" />
        </G>
      ) : (
        <Path
          d="M23 32V19Q23 15 27 15H45M115 15H133Q137 15 137 19V32M137 52V65Q137 69 133 69H115M45 69H27Q23 69 23 65V52"
          stroke="#31AA9D"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      )}
      <Ellipse cx="80" cy="67" rx="45" ry="5" fill="#153D63" opacity=".17" />
      <Path
        fill="#142E50"
        d="M42 52h14v13q0 3-3 3h-8q-3 0-3-3zm62 0h14v13q0 3-3 3h-8q-3 0-3-3zM50 38l-12-5v-5h9l6 7m57 3 12-5v-5h-9l-6 7"
      />
      <Path
        d="M42 58V43Q42 39 49 34L56 20Q58 16 64 16H96Q102 16 104 20L111 34Q118 39 118 43V58Q118 63 112 63H48Q42 63 42 58"
        fill={park ? '#6097E7' : '#13B7A0'}
      />
      <Path d="M54 34L60 22Q61 20 65 20H95Q99 20 100 22L106 34Z" fill="#163556" />
      <Path d="M60 32L65 22H88L73 32Z" fill="#315775" />
      <Path d="M46 39L53 34H107L114 39 96 43H64Z" fill={park ? '#9DC7FF' : '#66E6C9'} />
      <Path
        d="M47 42L65 45 61 50H49L46 47ZM113 42L95 45 99 50H111L114 47Z"
        fill={park ? '#DB3C59' : 'white'}
      />
      <Path d="M50 59L54 54H106L110 59Z" fill="#122F4B" />
      <Rect x="68" y="49" width="24" height="8" rx="2" fill="white" />
      <Path d="M72 53H88" stroke="#456990" strokeWidth="2" strokeDasharray="2 1" />
    </Svg>
  );
}
