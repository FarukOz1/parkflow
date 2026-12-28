import { memo } from 'react';
import Svg, { Circle, Ellipse, Path, G, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';

// A continuous waterfront illustration. Keep the vehicle and bridge at the
// right edge as the landscape narrows on phones.
const ranges = Array.from({ length: 31 }, (_, i) => i);
const city = ranges
  .map((i) => {
    const x = 95 + i * 24,
      h = 9 + ((i * 37) % 24);
    return 'M' + x + ' 210v-' + h + 'h7v-6h11v6h7v' + h + 'Z';
  })
  .join('');
const wires = ranges
  .slice(1, 23)
  .map((i) => {
    const t = i / 23;
    return 'M' + (471 + 279 * t) + ' ' + (37 + 4 * 108 * t * (1 - t)) + 'V161';
  })
  .join('');
const Wheel = memo(function Wheel() {
  return (
    <G>
      <Circle r={34} fill="#06162b" />
      <Circle r={28} fill="#1e3548" />
      <Circle r={23} stroke="#c0e6ea" strokeWidth={2} fill="#071c32" />
      {ranges.slice(0, 10).map((i) => (
        <Path
          key={i}
          transform={`rotate(${i * 36})`}
          fill={i % 2 ? '#86aabc' : '#d1eaf0'}
          d="M-3 0L-6-21L0-22L3-5L5 0Z"
        />
      ))}
      <Circle r={8} fill="#18354c" />
      <Circle r={4} fill="#96becd" />
    </G>
  );
});
export default memo(function CityScene() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 800 330" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <Stop stopColor="#10335a" />
          <Stop offset=".49" stopColor="#268497" />
          <Stop offset=".8" stopColor="#ffb477" />
          <Stop offset="1" stopColor="#ff9265" />
        </LinearGradient>
        <LinearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
          <Stop stopColor="#418b98" />
          <Stop offset="1" stopColor="#103751" />
        </LinearGradient>
        <LinearGradient id="paint" x1=".2" y1="0" x2=".35" y2="1">
          <Stop stopColor="#aaffef" />
          <Stop offset=".35" stopColor="#37e6c6" />
          <Stop offset=".52" stopColor="#11bfa9" />
          <Stop offset=".64" stopColor="#077978" />
          <Stop offset=".91" stopColor="#0d9990" />
          <Stop offset="1" stopColor="#0c4a56" />
        </LinearGradient>
        <LinearGradient id="glass" x1="0" y1="0" x2=".6" y2="1">
          <Stop stopColor="#afd9e2" />
          <Stop offset=".45" stopColor="#315d77" />
          <Stop offset="1" stopColor="#0a273f" />
        </LinearGradient>
        <LinearGradient id="fade">
          <Stop stopColor="#102342" />
          <Stop offset=".22" stopColor="#102342" stopOpacity=".96" />
          <Stop offset=".63" stopColor="#102342" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect width={800} height={250} fill="url(#sky)" />
      <Circle cx={556} cy={140} r={88} fill="#ffdd9a" opacity=".13" />
      <Circle cx={556} cy={140} r={66} fill="#ffe0a2" />
      <Path
        fill="#ffebb8"
        opacity=".4"
        d="M268 92h116l-73 4H194ZM571 102h123l-41 3h-93zM337 130l188-3-44 5H337Z"
      />
      <Path
        stroke="#e1f6f4"
        strokeWidth={2.2}
        fill="none"
        strokeLinecap="round"
        d="M342 51q10-3 15 6q3-11 14-12M385 76q5-3 11 3q4-7 11-8M330 80q6-3 12 4q1-9 9-9"
      />
      <Path fill="#506378" d="M0 174Q143 99 285 164Q335 173 370 161Q450 135 541 182Q650 147 800 130V213H0Z" />
      <Path d={city} fill="#284963" />
      <Path
        fill="#1b3751"
        d="M0 158H255V97l-7-8h8l14-39 14 39h9l-8 8v83h42v-20h5c4-26 42-26 48 0h6v28h57v-9h20v20h174l163-36v52H0Z"
      />
      <Path stroke="#e5ab69" strokeWidth={6} strokeDasharray="3 5" d="M259 103h25M159 185H420m95 9h163" />
      <Path stroke="#183048" strokeWidth={4} d="M314 198v-78M393 190v-70" />
      <Path stroke="#aec8d0" strokeWidth={1.4} d={wires} fill="none" opacity=".85" />
      <Path
        d="M179 174Q396 157 471 37Q610 253 750 37Q776 81 817 106"
        fill="none"
        stroke="#e3e8dd"
        strokeWidth={3}
      />
      <Path d="M180 162H800" stroke="#142940" strokeWidth={8} />
      <Path d="M180 157H800" stroke="#ffc182" strokeWidth={2} strokeDasharray="5 7" />
      {[471, 750].map((x) => (
        <G key={x} x={x}>
          <Path fill="#102d46" d="M-11 208L-6 24H5L13 208Z" />
          <Path fill="#8cb6be" d="M-6 24h3L-6 208h-5Z" />
          <Circle cy={19} r={3} fill="#ff7e63" />
        </G>
      ))}
      <Rect y={206} width={800} height={82} fill="url(#sea)" />
      <Path
        stroke="#76c1c8"
        strokeWidth={2}
        opacity=".6"
        d="M75 241H434m-86-6h82m-150-13h42m-42 45h144m-76-12h58m-182-4h99m381-43h76m-27 12h71m-87 16h79"
      />
      <G x={324} y={214}>
        <Path fill="#f4edd8" d="M2 13h79l-9 8H10ZM16 2h51v9H14zM30-4h21v5H30z" />
        <Path stroke="#1a4559" strokeWidth={4} strokeDasharray="4 3" d="M20 7h42" />
        <Path stroke="#fd9664" strokeWidth={3} d="M40-11v8" />
      </G>
      <Path fill="#0a203c" d="M0 272l800-26v84H0Z" />
      <Path fill="#1b3954" d="M0 297l800-39v72H0Z" />
      <Path fill="#c7eee6" opacity=".38" d="M350 330l106-50h10l-85 50Zm389-55h9l52 21v12Z" />
      <G x={753} y={189}>
        <Rect x={-3} y={14} width={6} height={75} fill="#95b8c7" />
        <Rect x={-24} y={-24} width={48} height={50} rx={11} stroke="white" strokeWidth={3} fill="#2364b6" />
        <Path d="M-6 16v-30h8a9 9 0 0 1 0 18h-8" strokeWidth={6} stroke="white" fill="none" />
      </G>
      <Rect width={800} height={330} fill="url(#fade)" />
      <G transform="translate(422 171) scale(.92)">
        <Ellipse cx={161} cy={138} rx={190} ry={16} fill="#07172e" opacity=".8" />
        <Path
          fill="url(#paint)"
          stroke="#087379"
          strokeWidth={1}
          d="M-6 109Q-10 94-4 83L7 65Q27 52 77 46L134 10Q171-3 237 5Q251 6 279 23L313 44L344 47L341 72L347 85L344 112L323 124H9Z"
        />
        <Path
          fill="#051729"
          d="M13 127l-6-15h17q5-50 44-47q35 1 38 48l127-2q4-48 39-48q40-1 44 48l26-4-7 12-27 7Z"
        />
        <G x={66} y={108}>
          <Wheel />
        </G>
        <G x={275} y={106}>
          <Wheel />
        </G>
        <Path
          fill="url(#glass)"
          stroke="#15314c"
          strokeLinejoin="round"
          strokeWidth={4}
          d="M92 48l46-32q32-12 89-6q21 1 35 14l28 18Z"
        />
        <Path fill="#0d263e" d="M96 48L143 14l12-2-33 35Zm90-40 12-1 6 39-14 1zm51 4 10 4 16 28h-8Z" />
        <Path d="M7 66l78-13 203-6 45 3-83 4-107 3-60 7Z" fill="#aeffed" />
        <Path d="M102 72l130-9-7 10-97 10Z" fill="#62f5db" opacity=".7" />
        <Path
          d="M112 57l-4 18 9 35h91l-8-61m67-4-20 12-21 49-17 3"
          stroke="#086468"
          strokeWidth={1.4}
          fill="none"
        />
        <Path fill="#092940" d="M89 47l4-10q13-4 22 1l-3 13H92Zm78 12h15v4h-15zm65-3h14v4h-14z" />
        <Path d="M2 76l38-9-12 13-29 4Z" fill="#f0ffff" />
        <Path d="M-4 99l28-6-7 16-20 2Z" fill="#08243d" />
        <Path d="M305 54l39 1-3 15-26-5Z" fill="#ff705b" />
        <Path d="M103 112h130" stroke="#54d6ce" strokeWidth={3} />
      </G>
    </Svg>
  );
});
