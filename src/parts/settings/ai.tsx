import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { CALL_TYPE, options } from '../../lib/labels';
import type { AiSettings, CallType, Scenario } from '../../lib/types';
import { Loaded } from '../../ui/basics';
import { Input, Select, Switch } from '../../ui/fields';
import { Group, SettingsForm } from './form';

const GENDERS = [
  { value: 'female', label: 'Woman' },
  { value: 'male', label: 'Man' },
];

export function AiTab() {
  const saved = useApi<AiSettings>('/api/settings/ai');
  const { data: defaults } = useApi<AiSettings>('/api/settings/ai/defaults');
  const [type, setType] = useState<CallType>('inbound_new');
  return (
    <Loaded query={saved}>
      {s => (
        <SettingsForm path="/api/settings/ai" saved={s} defaults={defaults}>
          {(v, change) => {
            const scenario = v.scenarios[type];
            const edit = (part: Partial<Scenario>) => change({ scenarios: { ...v.scenarios, [type]: { ...scenario, ...part } } });
            return (
              <>
                <Group title="Who answers">
                  <Input label="Clinic’s name" maxLength={120} value={v.clinicName} onChangeText={clinicName => change({ clinicName })} />
                  <Input label="Receptionist’s name" maxLength={60} value={v.agentName} onChangeText={agentName => change({ agentName })} />
                  <Select
                    label="Speaks as a"
                    hint="Hindi verbs depend on it. Choose a fitting voice in the Voice tab."
                    options={GENDERS}
                    value={v.agentGender}
                    onChange={gender => change({ agentGender: gender as AiSettings['agentGender'] })}
                  />
                  <Input label="Personality" hint="The same on every call." lines={7} maxLength={20000} value={v.personality} onChangeText={personality => change({ personality })} />
                  <Switch label="Say that the call is recorded" hint="Part of the greeting while recording is on." checked={v.recordingNotice} onChange={recordingNotice => change({ recordingNotice })} />
                </Group>
                <Group title="What to do on each kind of call">
                  <Select label="Kind of call" options={options(CALL_TYPE)} value={type} onChange={next => setType(next as CallType)} />
                  <Input label="Opening" hint="{agent}, {clinic} and {client} are filled in." lines={2} maxLength={1000} value={scenario.opening} onChangeText={opening => edit({ opening })} />
                  <Input label="Instructions" lines={7} maxLength={8000} value={scenario.instructions} onChangeText={instructions => edit({ instructions })} />
                </Group>
              </>
            );
          }}
        </SettingsForm>
      )}
    </Loaded>
  );
}
