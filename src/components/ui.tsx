import { Ionicons } from '@expo/vector-icons';
import { useRef, useState, type ReactNode } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C, RADIUS } from '@/constants/theme';

/** A page: dark title bar on top, scrolling content below. */
export function Screen({ title, subtitle, onBack, right, children }: {
  title: string; subtitle?: string; onBack?: () => void; right?: ReactNode; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={s.screen}>
      <View style={[s.header, { paddingTop: insets.top + 14 }]}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color="#fff" />
          </Pressable>
        ) : null}
        <View style={s.headerText}>
          <Text style={s.title} accessibilityRole="header">{title}</Text>
          {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
          <View style={s.column}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function Card({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.card, style]}>
      {title ? (
        <View style={s.cardHead}>
          <Text style={s.cardTitle} accessibilityRole="header">{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

type ButtonKind = 'accent' | 'dark' | 'ghost';
export function Button({ title, onPress, kind = 'accent', disabled, small }: {
  title: string; onPress: () => void; kind?: ButtonKind; disabled?: boolean; small?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [s.btn, small && s.btnSmall, BTN[kind], (pressed || disabled) && s.dim]}>
      <Text style={[s.btnText, small && s.btnTextSmall, { color: kind === 'dark' ? '#fff' : kind === 'ghost' ? C.text : '#14100a' }]}>{title}</Text>
    </Pressable>
  );
}

/** A text link, used for small actions such as Delete. */
export function LinkButton({ title, onPress, label, danger }: { title: string; onPress: () => void; label?: string; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label ?? title}>
      <Text style={[s.link, danger && { color: C.err }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, optional, error, style, ...input }: { label: string; optional?: boolean; error?: string } & TextInputProps) {
  return (
    <View style={s.field}>
      <Text style={s.label}>
        {label}
        {optional ? <Text style={s.optional}>  optional</Text> : null}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#8b96a5"
        style={[s.input, error ? s.inputBad : null, input.editable === false && s.inputOff, style]}
        {...input}
      />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

/** How many options a search box lists at once; typing narrows the rest down. */
const MAX_OPTIONS = 8;

/**
 * One choice from a list, as a type-and-search box: tap it to see every option,
 * type to narrow them down, tap one to choose it.
 */
export function SearchSelect<T extends string>({ label, options, value, onChange, error, empty, placeholder = 'Type to search' }: {
  label?: string; options: readonly (readonly [T, string])[]; value: T | ''; onChange: (value: T) => void; error?: string; empty?: string; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // True while a finger is on an option, so the blur that comes first does not close the list under it.
  const pressing = useRef(false);

  const selected = options.find(([key]) => key === value)?.[1] ?? '';
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter(([, text]) => text.toLowerCase().includes(q)) : options;

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (key: T) => {
    pressing.current = false;
    onChange(key);
    close();
    Keyboard.dismiss();
  };

  if (options.length === 0 && empty) {
    return (
      <View style={s.field}>
        {label ? <Text style={s.label}>{label}</Text> : null}
        <Text style={s.muted}>{empty}</Text>
        {error ? <Text style={s.error}>{error}</Text> : null}
      </View>
    );
  }

  return (
    <View style={s.field}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.searchBox}>
        <TextInput
          accessibilityLabel={label ?? placeholder}
          accessibilityRole="combobox"
          accessibilityState={{ expanded: open }}
          style={[s.input, s.searchInput, error ? s.inputBad : null]}
          value={open ? query : selected}
          onChangeText={(text) => {
            setQuery(text);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => !pressing.current && close(), 150)}
          onSubmitEditing={() => (shown.length > 0 ? choose(shown[0][0]) : close())}
          placeholder={selected || placeholder}
          placeholderTextColor={open && selected ? C.text : '#8b96a5'}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="done"
        />
        <View style={s.searchIcon} pointerEvents="none">
          <Ionicons name={open ? 'search' : 'chevron-down'} size={18} color={C.muted} />
        </View>
      </View>
      {open ? (
        <View style={s.options}>
          {shown.length === 0 ? <Text style={[s.muted, s.optionNone]}>No matches. Try another word.</Text> : null}
          {shown.slice(0, MAX_OPTIONS).map(([key, text], i) => {
            const on = key === value;
            return (
              <Pressable
                key={key}
                onPressIn={() => (pressing.current = true)}
                onPress={() => choose(key)}
                accessibilityRole="button"
                accessibilityLabel={text}
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [s.option, i > 0 && s.optionLine, (on || pressed) && s.optionOn]}>
                <Text style={[s.optionText, on && s.bold]}>{text}</Text>
                {on ? <Ionicons name="checkmark" size={18} color={C.accentDark} /> : null}
              </Pressable>
            );
          })}
          {shown.length > MAX_OPTIONS ? <Text style={[s.muted, s.optionNone, s.optionLine]}>{shown.length - MAX_OPTIONS} more. Type to find yours.</Text> : null}
        </View>
      ) : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

/** A row of choices where one is always on: page sections, filters, AM / PM. */
export function Segments<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void;
}) {
  return (
    <View style={s.segments} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map(([key, text]) => {
        const on = key === value;
        return (
          <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityLabel={text} accessibilityState={{ selected: on }} style={[s.segment, on && s.segmentOn]}>
            <Text style={[s.segmentText, on && s.segmentTextOn]} numberOfLines={1}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type Tone = 'plain' | 'warn' | 'live' | 'done' | 'off';
const TONES: Record<Tone, [string, string]> = {
  plain: ['#e9edf2', C.text],
  warn: ['#fff1dc', C.warn],
  live: ['#e1efff', '#1257a8'],
  done: ['#dff4ea', '#14744a'],
  off: ['#fde4e4', '#a82a2a'],
};
export function Pill({ text, tone = 'plain' }: { text: string; tone?: Tone }) {
  const [bg, fg] = TONES[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export const Empty = ({ text }: { text: string }) => <Text style={s.empty}>{text}</Text>;

export type Message = { text: string; kind: 'ok' | 'error' } | null;
export function Msg({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[s.msg, { color: message.kind === 'ok' ? C.ok : C.err }]}>
      {message.text}
    </Text>
  );
}

/** A label and its value on one line. */
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

const BTN: Record<ButtonKind, ViewStyle> = {
  accent: { backgroundColor: C.accent },
  dark: { backgroundColor: C.ink },
  ghost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
};

export const s = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: C.tint },
  header: { backgroundColor: C.ink, paddingHorizontal: 18, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1 },
  title: { color: '#fff', fontSize: 22, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,.75)', fontSize: 13, marginTop: 2 },
  body: { padding: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 640, gap: 14 },
  card: { backgroundColor: '#fff', borderRadius: RADIUS, borderWidth: 1, borderColor: C.line, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: C.text, flexShrink: 1 },
  btn: { minHeight: 48, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 40, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '600' },
  btnTextSmall: { fontSize: 14 },
  dim: { opacity: 0.6 },
  link: { color: C.accentDark, fontWeight: '600', fontSize: 14 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: C.text },
  optional: { fontWeight: '400', color: C.muted, fontSize: 12 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#c9d1dc', borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: C.text, backgroundColor: '#fff' },
  inputBad: { borderColor: C.err },
  inputOff: { backgroundColor: C.tint, color: C.muted },
  error: { color: C.err, fontSize: 13 },
  muted: { color: C.muted, fontSize: 14 },
  searchBox: { justifyContent: 'center' },
  searchInput: { paddingRight: 40 },
  searchIcon: { position: 'absolute', right: 12 },
  options: { borderWidth: 1, borderColor: '#c9d1dc', borderRadius: 10, backgroundColor: '#fff', overflow: 'hidden' },
  option: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  optionLine: { borderTopWidth: 1, borderTopColor: C.line },
  optionOn: { backgroundColor: C.tint },
  optionText: { fontSize: 16, color: C.text, flexShrink: 1 },
  optionNone: { padding: 12 },
  bold: { fontWeight: '700' },
  segments: { flexDirection: 'row', backgroundColor: '#e3e8ef', borderRadius: 10, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: 6, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#fff' },
  segmentText: { fontSize: 13, fontWeight: '600', color: C.muted },
  segmentTextOn: { color: C.text },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '700' },
  empty: { color: C.muted, fontSize: 14, paddingVertical: 6 },
  msg: { fontSize: 14, fontWeight: '500' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { color: C.muted, fontSize: 14 },
  rowValue: { color: C.text, fontSize: 14, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  item: { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12, gap: 6 },
  itemTitle: { fontSize: 16, fontWeight: '700', color: C.text },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
});
