import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../lib/api';
import { useAction, useApi, useMe } from '../../lib/hooks';
import type { Keys } from '../../lib/types';
import { Badge, Btn, Card, Loaded, Screen, Section, Txt } from '../../ui/basics';
import { Input } from '../../ui/fields';
import { layout, useColors } from '../../ui/theme';

const NAMES: Record<keyof Keys, string> = { sarvamApiKey: 'Sarvam API key', plivoAuthId: 'Plivo Auth ID', plivoAuthToken: 'Plivo Auth Token' };
const EMPTY = { sarvamApiKey: '', plivoAuthId: '', plivoAuthToken: '' };
type Check = Record<'sarvam' | 'plivo', { ok: boolean; error?: string }>;

export function KeysTab() {
  const c = useColors();
  const { can } = useMe();
  const keys = useApi<Keys>('/api/settings/keys');
  const [typed, setTyped] = useState(EMPTY);
  const check = useAction(() => api<Check>('POST', '/api/settings/keys/test'));
  const save = useAction(() => api('PUT', '/api/settings/keys', Object.fromEntries(Object.entries(typed).filter(([, v]) => v.trim()))), {
    success: 'Keys saved',
    onDone: () => {
      setTyped(EMPTY);
      check.reset();
    },
  });
  const may = can('settings.manage');
  return (
    <Screen onRefresh={keys.refetch}>
      <Txt soft>Stored encrypted. Nobody can read them again, only replace them.</Txt>
      <Loaded query={keys}>
        {k => (
          <View style={styles.keys}>
            {(Object.keys(NAMES) as (keyof Keys)[]).map(name => (
              <Input
                key={name}
                label={NAMES[name]}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="off"
                editable={may}
                placeholder={k[name].set ? 'Type a new one to replace it' : 'Not set yet'}
                hint={k[name].set ? `Saved, ends in ${k[name].last4}` : 'Not set'}
                value={typed[name]}
                onChangeText={text => setTyped({ ...typed, [name]: text })}
              />
            ))}
            {may && <Btn kind="primary" title="Save keys" disabled={save.isPending || !Object.values(typed).some(v => v.trim())} onPress={() => save.mutate()} />}
          </View>
        )}
      </Loaded>
      {may && (
        <Section title="Check">
          <Btn title={check.isPending ? 'Checking…' : 'Check the saved keys'} disabled={check.isPending} onPress={() => check.mutate()} />
          {check.data && (
            <Card style={layout.gap}>
              <Result name="Sarvam" of={check.data.sarvam} bad={c.bad} />
              <Result name="Plivo" of={check.data.plivo} bad={c.bad} />
            </Card>
          )}
        </Section>
      )}
    </Screen>
  );
}

const Result = ({ name, of, bad }: { name: string; of: Check['plivo']; bad: string }) => (
  <View style={layout.between}>
    <Txt>{name}</Txt>
    {of.ok ? (
      <Badge tone="good">Works</Badge>
    ) : (
      <Txt color={bad} style={styles.error}>
        {of.error}
      </Txt>
    )}
  </View>
);

const styles = StyleSheet.create({ keys: { gap: 16 }, error: { flex: 1, textAlign: 'right' } });
