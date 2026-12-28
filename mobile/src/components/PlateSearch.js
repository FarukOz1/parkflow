import { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkPlate } from './PlateScanCard';
import { Button } from './ui';
import { Tap, Icon } from './Design';
import { Section, c } from './Customer';
import { colors } from '../theme';

/** @param {{input:string,setInput:(s:string)=>void,setPlate:(s:string)=>void,personal?:boolean}} props */
export default function PlateSearch({ input, setInput, setPlate, personal = false }) {
  const [invalid, setInvalid] = useState(false);
  const [focus, setFocus] = useState(false);
  const checked = checkPlate(input);
  function search() {
    if (!checked.plate) return setInvalid(true);
    Keyboard.dismiss();
    setPlate(checked.plate);
  }
  return (
    <View style={c.panel}>
      <Section glyph="car" title="Aracımı bul" />
      <Text style={c.muted}>
        {personal
          ? 'Giriş, çıkış ve ücret bilgileri için hesabınıza kayıtlı plakayı girin.'
          : 'Park yerinizi ve ücretinizi görmek için plakanızı girin.'}
      </Text>
      <View style={[s.field, focus && s.focus, invalid && { borderColor: colors.red }]}>
        <Text style={s.tr}>TR</Text>
        <TextInput
          accessibilityLabel="Plaka"
          placeholder="34 ABC 123"
          placeholderTextColor="#667A90"
          value={input}
          autoCorrect={false}
          autoCapitalize="characters"
          returnKeyType="search"
          maxLength={14}
          style={s.input}
          onSubmitEditing={search}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onChangeText={(value) => {
            setInput(value.toUpperCase());
            setInvalid(false);
          }}
        />
        {input.length > 0 ? (
          <Tap
            accessibilityLabel="Plakayı temizle"
            style={s.clear}
            onPress={() => {
              setInput('');
              setInvalid(false);
            }}
          >
            <Icon name="close" size={18} color={colors.muted} />
          </Tap>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>
      {invalid && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {checked.error || 'Plakanızı girin.'}
        </Text>
      )}
      <Button label="Park bilgilerimi göster" icon="search" onPress={search} />
    </View>
  );
}

const s = StyleSheet.create({
  field: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#B6C7D9',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 62,
  },
  tr: {
    backgroundColor: '#1B4CAA',
    color: 'white',
    fontSize: 13,
    fontWeight: '800',
    width: 39,
    textAlign: 'center',
    alignSelf: 'stretch',
    paddingTop: 32,
  },
  input: {
    fontSize: 23,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
    textAlign: 'center',
    letterSpacing: 1.4,
    paddingVertical: 10,
    minWidth: 0,
  },
  focus: { borderColor: colors.green },
  clear: { width: 44, height: 50, justifyContent: 'center', alignItems: 'center' },
});
