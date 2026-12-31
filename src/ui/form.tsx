import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from '../lib/native';
import { Btn, IconBtn, Txt } from './basics';
import { layout, useColors } from './theme';

type FormProps = {
  title: string;
  submit?: string;
  pending: boolean;
  /** What has to be filled in, by its name on screen. */
  needs?: Record<string, unknown>;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
};

/** The first thing that is missing, or null. */
export const missing = (needs: Record<string, unknown>) =>
  Object.entries(needs).find(([, v]) => v === '' || v === null || v === undefined || Number.isNaN(v) || (typeof v === 'string' && !v.trim()))?.[0] ?? null;

/** A form over the whole screen, shown for as long as it is rendered. */
export function Form({ title, submit = 'Save', pending, needs = {}, onSubmit, onClose, children }: FormProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={[layout.fill, { backgroundColor: c.page, paddingTop: insets.top }]}>
        <View style={[layout.between, styles.head, { borderColor: c.line }]}>
          <Txt size={20} bold style={layout.fill}>
            {title}
          </Txt>
          <IconBtn label="Close" icon={X} onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        <View style={[layout.row, styles.foot, { borderColor: c.line, paddingBottom: insets.bottom + 12 }]}>
          <Btn fill title="Cancel" onPress={onClose} />
          <Btn
            fill
            kind="primary"
            title={pending ? 'Saving…' : submit}
            disabled={pending}
            onPress={() => {
              const field = missing(needs);
              if (field) toast(`Fill in: ${field}`);
              else onSubmit();
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { paddingLeft: 16, paddingRight: 8, minHeight: 56, borderBottomWidth: 1 },
  body: { padding: 16, gap: 16 },
  foot: { gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});
