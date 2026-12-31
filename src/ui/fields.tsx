import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Switch as NativeSwitch, TextInput, type TextInputProps, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showDate } from '../lib/time';
import { IconBtn, Txt } from './basics';
import { layout, useColors } from './theme';

function Field({ label, hint, children }: { label?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      {label && (
        <Txt size={14} bold>
          {label}
        </Txt>
      )}
      {children}
      {hint && (
        <Txt size={13} soft>
          {hint}
        </Txt>
      )}
    </View>
  );
}

function useBox() {
  const c = useColors();
  return { borderColor: c.line, backgroundColor: c.surface, color: c.ink };
}

type InputProps = Omit<TextInputProps, 'onChange'> & { label?: string; hint?: string; lines?: number };
export function Input({ label, hint, lines, editable = true, ...props }: InputProps) {
  const c = useColors();
  return (
    <Field label={label} hint={hint}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.soft}
        multiline={Boolean(lines)}
        editable={editable}
        {...props}
        style={[styles.box, useBox(), lines ? { minHeight: lines * 22 + 20, textAlignVertical: 'top' } : null, !editable && styles.off]}
      />
    </Field>
  );
}

type NumberProps = { label: string; hint?: string; value: number; onChange: (value: number) => void; limits?: [min: number, max: number] };
/** NaN while the field is empty. Says so when the number is outside the limits. */
export function NumberInput({ value, onChange, limits, hint, ...props }: NumberProps) {
  const [text, setText] = useState(String(value));
  // Its own text while typing ("1." is 1), the value when that was changed from outside
  const shown = Object.is(Number(text.trim() || NaN), value) ? text : Number.isNaN(value) ? '' : String(value);
  return (
    <Input
      {...props}
      hint={limits && !(value >= limits[0] && value <= limits[1]) ? `Has to be from ${limits[0]} to ${limits[1]}` : hint}
      keyboardType="numbers-and-punctuation"
      value={shown}
      onChangeText={next => {
        setText(next);
        onChange(Number(next.trim().replace(',', '.') || NaN));
      }}
    />
  );
}

export type Option = { value: string; label: string };
type SelectProps = {
  label: string;
  hint?: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  /** The choice of nothing, "" */
  empty?: string;
  disabled?: boolean;
  /** In a bar of filters: small, and without the label above. */
  filter?: boolean;
};
export function Select({ label, hint, value, options, onChange, empty, disabled, filter }: SelectProps) {
  const c = useColors();
  const box = useBox();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const all = empty === undefined ? options : [{ value: '', label: empty }, ...options];
  const chosen = all.find(o => o.value === value);
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${chosen?.label ?? 'not chosen'}`}
      disabled={disabled}
      onPress={() => setOpen(true)}
      style={[
        styles.box, layout.between, filter && styles.filter, { backgroundColor: box.backgroundColor, borderColor: box.borderColor },
        filter && value ? { borderColor: c.accent, backgroundColor: c.accentTint } : null, disabled && styles.off,
      ]}
    >
      <Txt size={filter ? 14 : 16} numberOfLines={1} soft={!filter && !value} style={filter ? undefined : layout.fill}>
        {chosen?.label ?? 'Choose'}
      </Txt>
      <ChevronDown size={16} color={c.soft} />
    </Pressable>
  );
  return (
    <>
      {filter ? button : <Field label={label} hint={hint}>{button}</Field>}
      <Modal visible={open} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close" style={styles.behind} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 8 }]}>
          <Txt size={18} bold style={styles.sheetTitle}>
            {label}
          </Txt>
          <FlatList
            data={all}
            keyExtractor={o => o.value}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: item.value === value }}
                android_ripple={{ color: c.raised }}
                style={[layout.between, styles.option]}
                onPress={() => {
                  setOpen(false);
                  if (item.value !== value) onChange(item.value);
                }}
              >
                <Txt style={layout.fill} bold={item.value === value}>
                  {item.label}
                </Txt>
                {item.value === value && <Check size={20} color={c.accent} />}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}

type SwitchProps = { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean };
export function Switch({ label, hint, checked, onChange, disabled }: SwitchProps) {
  const c = useColors();
  return (
    <View style={layout.between}>
      <View style={layout.fill}>
        <Txt bold>{label}</Txt>
        {hint && (
          <Txt size={14} soft>
            {hint}
          </Txt>
        )}
      </View>
      <NativeSwitch
        accessibilityLabel={label}
        value={checked}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: c.accent, false: c.line }}
        thumbColor="#ffffff"
      />
    </View>
  );
}

export function Checkbox({ label, checked, onChange, disabled }: SwitchProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[layout.row, styles.check, disabled && styles.off]}
    >
      <View style={[styles.tick, { borderColor: checked ? c.accent : c.soft, backgroundColor: checked ? c.accent : 'transparent' }]}>
        {checked && <Check size={16} color={c.onAccent} />}
      </View>
      <Txt style={styles.checkText}>{label}</Txt>
    </Pressable>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
type PickProps = { label: string; value: string; onChange: (value: string) => void; clear?: boolean; disabled?: boolean; bare?: boolean };

/** "YYYY-MM-DD" and "HH:mm", as they stand on the clinic's calendar: no time zone is involved. */
export const DateField = (props: PickProps) => (
  <Pick
    {...props}
    shown={props.value && showDate(`${props.value}T12:00:00+05:30`)}
    open={() => {
      const [y, m, d] = props.value.split('-').map(Number);
      DateTimePickerAndroid.open({
        mode: 'date',
        value: props.value ? new Date(y, m - 1, d) : new Date(),
        onValueChange: (_, day) => props.onChange(`${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`),
      });
    }}
  />
);
export const TimeField = (props: PickProps) => (
  <Pick
    {...props}
    shown={props.value}
    open={() => {
      const [h, m] = (props.value || '10:00').split(':').map(Number);
      DateTimePickerAndroid.open({
        mode: 'time',
        is24Hour: true,
        value: new Date(2000, 0, 1, h, m),
        onValueChange: (_, time) => props.onChange(`${two(time.getHours())}:${two(time.getMinutes())}`),
      });
    }}
  />
);
function Pick({ label, value, shown, open, onChange, clear, disabled, bare }: PickProps & { shown: string; open: () => void }) {
  const { borderColor, backgroundColor } = useBox();
  const button = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${shown || 'not set'}`}
      disabled={disabled}
      onPress={open}
      style={[styles.box, layout.between, bare && styles.filter, { borderColor, backgroundColor }, disabled && styles.off]}
    >
      <Txt size={bare ? 14 : 16} soft={!value}>
        {shown || (bare ? label : 'Not set')}
      </Txt>
      {clear && value ? <IconBtn label={`Clear ${label}`} icon={X} onPress={() => onChange('')} /> : null}
    </Pressable>
  );
  return bare ? button : <Field label={label}>{button}</Field>;
}

/** Reports what was typed once the typing pauses. */
export function SearchBox({ placeholder, onSearch }: { placeholder: string; onSearch: (text: string) => void }) {
  const c = useColors();
  const { borderColor, backgroundColor } = useBox();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <View style={[styles.box, layout.row, styles.search, { borderColor, backgroundColor }]}>
      <Search size={18} color={c.soft} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={c.soft}
        returnKeyType="search"
        style={[layout.fill, styles.searchText, { color: c.ink }]}
        onChangeText={text => {
          clearTimeout(timer.current);
          timer.current = setTimeout(() => onSearch(text.trim()), 300);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 4 },
  box: { borderWidth: 1, borderRadius: 10, minHeight: 46, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  filter: { minHeight: 38, maxWidth: 240, gap: 4, paddingVertical: 4 },
  off: { opacity: 0.5 },
  behind: { flex: 1, backgroundColor: 'rgba(5,20,20,0.5)' },
  sheet: { maxHeight: '75%', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8 },
  sheetTitle: { paddingHorizontal: 20, paddingVertical: 12 },
  option: { paddingHorizontal: 20, minHeight: 50 },
  check: { gap: 10, minHeight: 40 },
  checkText: { flexShrink: 1 },
  tick: { width: 22, height: 22, borderWidth: 2, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  search: { gap: 8 },
  searchText: { fontSize: 16, padding: 0 },
});
