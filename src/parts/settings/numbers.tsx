import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../lib/api';
import { useAction, useApi, useMe } from '../../lib/hooks';
import type { PhoneNumber, VoiceOptions, VoiceSettings } from '../../lib/types';
import { ask, Badge, Btn, Empty, Loaded, Row, Rows, Screen, Txt } from '../../ui/basics';
import { Input, Select, Switch } from '../../ui/fields';
import { Form } from '../../ui/form';
import { layout } from '../../ui/theme';
import { voiceName, voiceOptions } from './voice';

export function NumbersTab() {
  const { can } = useMe();
  const numbers = useApi<PhoneNumber[]>('/api/settings/numbers');
  const [editing, setEditing] = useState<PhoneNumber | 'new' | null>(null);
  const remove = useAction((n: PhoneNumber) => api('DELETE', `/api/settings/numbers/${n.id}`), { success: 'Number removed' });
  const may = can('settings.manage');
  return (
    <Screen onRefresh={numbers.refetch}>
      <Txt soft>Your Plivo numbers. Calls to a number that is not here, or not active, are hung up.</Txt>
      {may && <Btn kind="primary" icon={Plus} title="Add number" onPress={() => setEditing('new')} />}
      <Loaded query={numbers}>
        {list =>
          list.length ? (
            <Rows>
              {list.map(n => (
                <Row
                  key={n.id}
                  title={n.number}
                  note={`${n.label}\nVoice: ${n.settings?.tts?.speaker ? voiceName(n.settings.tts.speaker) : 'shared'} · Personality: ${n.prompt ? 'its own' : 'shared'}`}
                  right={n.active ? <Badge tone="good">Active</Badge> : <Badge>Not active</Badge>}
                  below={
                    may && (
                      <View style={[layout.wrap, styles.buttons]}>
                        <Btn small title="Edit" onPress={() => setEditing(n)} />
                        <Btn
                          small
                          kind="danger"
                          title="Remove"
                          onPress={() => ask('Remove number', `Calls to ${n.number} will be hung up from now on. The calls so far stay.`, 'Remove', () => remove.mutate(n), true)}
                        />
                      </View>
                    )
                  }
                />
              ))}
            </Rows>
          ) : (
            <Empty>No numbers yet. Add the number you bought at Plivo.</Empty>
          )
        }
      </Loaded>
      {editing && <NumberForm number={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function NumberForm({ number: n, onClose }: { number?: PhoneNumber; onClose: () => void }) {
  const { data: options } = useApi<VoiceOptions>('/api/settings/voice/options');
  const { data: shared } = useApi<VoiceSettings>('/api/settings/voice');
  const [number, setNumber] = useState(n?.number ?? '');
  const [label, setLabel] = useState(n?.label ?? '');
  const [active, setActive] = useState(n?.active ?? true);
  const [speaker, setSpeaker] = useState(n?.settings?.tts?.speaker ?? '');
  const [prompt, setPrompt] = useState(n?.prompt ?? '');
  const save = useAction(
    () => {
      // Its other own settings, made through the API, stay
      const { tts, ...others } = n?.settings ?? {};
      const { speaker: before, ...rest } = tts ?? {};
      const voice = speaker ? { ...rest, speaker } : rest;
      const settings = Object.keys(voice).length ? { ...others, tts: voice } : others;
      const data = { number, label, active, prompt: prompt.trim() || null, settings: Object.keys(settings).length ? settings : null };
      return n ? api('PATCH', `/api/settings/numbers/${n.id}`, data) : api('POST', '/api/settings/numbers', data);
    },
    { success: 'Number saved', onDone: onClose },
  );
  const model = n?.settings?.tts?.model ?? shared?.tts.model;
  return (
    <Form title={n ? 'Edit number' : 'Add number'} needs={{ Number: number, Name: label }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Number" keyboardType="phone-pad" placeholder="+91 80 3123 4567" value={number} onChangeText={setNumber} />
      <Input label="Name" maxLength={100} placeholder="Reception" value={label} onChangeText={setLabel} />
      <Select label="Voice" empty="Shared voice" options={options && model ? voiceOptions(options, model, speaker) : []} value={speaker} onChange={setSpeaker} />
      <Input label="Personality of its own" hint="Leave empty to use the shared one." lines={5} maxLength={20000} value={prompt} onChangeText={setPrompt} />
      <Switch label="Active" checked={active} onChange={setActive} />
    </Form>
  );
}

const styles = StyleSheet.create({ buttons: { marginTop: 6 } });
