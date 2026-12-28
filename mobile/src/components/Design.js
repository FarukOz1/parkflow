/// <reference path="../assets.d.ts" />
import { createContext, useContext, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';

const paths = {
  chart: 'M4 3v17h17M9 15v-5m5 5V5m5 10V8',
  transfer: 'M3 7h17l-4-4M21 17H4l4 4',
  right: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14M5 19L19 5',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 6 0 0 1 16 0v2',
  home: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  car: 'M3 11l3-6h12l3 6v7H3ZM3 11h18M6 14h2m8 0h2M5 18v2m14-2v2',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  pin: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  check: 'M4 12l5 5L20 6',
  upload: 'M12 16V3M6 9l6-6 6 6M3 15v6h18v-6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z',
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  card: 'M2 5h20v14H2ZM2 10h20M6 15h4',
  mail: 'M2 5h20v14H2ZM2 6l10 8L22 6',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
};
/** @param {{name:keyof typeof paths,size?:number,color?:string}} props */
export function Icon({ name, size = 20, color = colors.greenDark }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const Reduced = createContext(true);
export const useReducedMotion = () => useContext(Reduced);
const native = Platform.OS !== 'web';
/** @param {{children:import('react').ReactNode}} props */
export function MotionProvider({ children }) {
  const [reduce, set] = useState(true);
  useEffect(() => {
    if (!native && typeof window !== 'undefined' && window.matchMedia) {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => set(query.matches);
      update();
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    AccessibilityInfo.isReduceMotionEnabled().then(set);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', set);
    return () => listener.remove();
  }, []);
  return <Reduced.Provider value={reduce}>{children}</Reduced.Provider>;
}
const AnimatedPress = Animated.createAnimatedComponent(Pressable);
/** @param {Omit<import('react-native').PressableProps,'style'|'children'> & {style?:import('react-native').StyleProp<import('react-native').ViewStyle>,children:import('react').ReactNode}} props */
export function Tap({ style, children, ...props }) {
  const reduce = useContext(Reduced);
  const [scale] = useState(() => new Animated.Value(1));
  const [hover, setHover] = useState(false);
  /** @param {number} toValue */
  const move = (toValue) =>
    Animated.timing(scale, { toValue, duration: toValue === 1 ? 155 : 80, useNativeDriver: native }).start();
  return (
    <AnimatedPress
      accessibilityRole="button"
      {...props}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onPressIn={() => {
        if (!reduce) move(0.965);
      }}
      onPressOut={() => {
        if (!reduce) move(1);
      }}
      style={[
        style,
        hover && !props.disabled && { opacity: 0.87 },
        !reduce && !props.disabled && { transform: [{ scale }] },
      ]}
    >
      {children}
    </AnimatedPress>
  );
}
/** @param {{children:import('react').ReactNode}} props */
export function Reveal({ children }) {
  const reduce = useContext(Reduced);
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const animation = Animated.timing(progress, { toValue: 1, duration: 260, useNativeDriver: native });
    animation.start();
    return () => animation.stop();
  }, [reduce, progress]);
  return (
    <Animated.View
      style={
        !reduce && {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }],
        }
      }
    >
      {children}
    </Animated.View>
  );
}
/** @param {{light?:boolean}} props */
export function Brand({ light = false }) {
  return (
    <View style={s.line}>
      <View style={s.logo}>
        <Text style={s.letter}>P</Text>
      </View>
      <Text style={[s.name, light && { color: 'white' }]}>ParkFlow</Text>
    </View>
  );
}
/** @param {{onPress:()=>void}} props */
export function SignOut({ onPress }) {
  return (
    <Tap style={s.logout} onPress={onPress}>
      <Icon name="exit" size={17} />
      <Text style={{ fontWeight: '600', color: colors.greenDark }}>Çıkış yap</Text>
    </Tap>
  );
}
/** @param {{wide?:boolean}} props */
export function Skyline({ wide = false }) {
  return (
    <View style={[s.banner, wide && s.wide]}>
      <View style={{ padding: wide ? 34 : 17, zIndex: 1 }}>
        <Brand light />
        {wide && <Text style={s.hero}>İstanbul’da{'\n'}park kolay.</Text>}
      </View>
      <View style={wide ? s.large : s.small}>
        <Image
          source={require('../../assets/istanbul.png')}
          style={{ width: '100%', height: '100%' }}
          resizeMode="contain"
        />
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  line: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  logo: {
    width: 36,
    height: 36,
    backgroundColor: colors.mint,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  letter: { fontSize: 27, fontStyle: 'italic', color: colors.text, fontWeight: '900' },
  name: { fontSize: 23, fontWeight: '800', letterSpacing: -0.85, color: colors.text },
  logout: { flexDirection: 'row', gap: 6, minHeight: 44, alignItems: 'center' },
  banner: {
    backgroundColor: colors.text,
    overflow: 'hidden',
    justifyContent: 'space-between',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  wide: { flex: 1, borderTopRightRadius: 0, borderBottomLeftRadius: 22 },
  large: { width: '100%', aspectRatio: 640 / 420 },
  small: { width: '100%', aspectRatio: 640 / 420, marginTop: -52 },
  hero: { fontSize: 39, fontWeight: '800', color: 'white', letterSpacing: -1.4, marginTop: 48 },
});
