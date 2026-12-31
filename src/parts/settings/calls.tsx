import { View } from 'react-native';
import { useApi } from '../../lib/hooks';
import { WEEKDAYS } from '../../lib/time';
import type { CallSettings, Limits } from '../../lib/types';
import { ask, Loaded, Txt } from '../../ui/basics';
import { Checkbox, NumberInput, Switch, TimeField } from '../../ui/fields';
import { layout } from '../../ui/theme';
import { Group, SettingsForm } from './form';

type NumberKey = { [K in keyof CallSettings]: CallSettings[K] extends number ? K : never }[keyof CallSettings];

export function CallsTab() {
  const saved = useApi<CallSettings>('/api/settings/calls');
  const options = useApi<{ limits: Limits; defaults: CallSettings }>('/api/settings/calls/options');
  return (
    <Loaded query={saved}>
      {s => (
        <Loaded query={options}>
          {({ limits, defaults }) => (
            <SettingsForm path="/api/settings/calls" saved={s} defaults={defaults}>
              {(v, change) => <Fields v={v} limits={limits} change={change} />}
            </SettingsForm>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}

function Fields({ v, limits, change }: { v: CallSettings; limits: Limits; change: (part: Partial<CallSettings>) => void }) {
  const number = (key: NumberKey, label: string, hint?: string) => (
    <NumberInput label={label} hint={hint} limits={limits[key]} value={v[key]} onChange={n => change({ [key]: n })} />
  );
  const autoDial = (on: boolean) => {
    if (!on) return change({ autoDialerEnabled: false });
    ask(
      'Turn on automatic calls?',
      'Once you save, the AI rings real patients by itself, including those already waiting for a call. Each call costs money at Plivo and Sarvam.',
      'Turn on',
      () => change({ autoDialerEnabled: true }),
    );
  };
  return (
    <>
      <Group title="AI on calls">
        <Switch
          label="AI answers and makes calls"
          hint={
            v.aiEnabled
              ? 'Turn this off to leave every call to the team.'
              : 'Off. Calls ring only for team members who are online, at any hour. When nobody takes one, it is cut and shown as missed.'
          }
          checked={v.aiEnabled}
          onChange={aiEnabled => change({ aiEnabled })}
        />
      </Group>

      <Group title="Automatic AI calls" note="To patients assigned to the AI: soon after they are added, and before each visit.">
        <Switch
          label="Call automatically"
          disabled={!v.aiEnabled}
          hint={!v.aiEnabled ? 'Paused, because the AI is off.' : v.autoDialerEnabled ? 'The AI calls real people by itself during the hours below.' : 'Off. The AI calls only when someone presses “AI call”.'}
          checked={v.autoDialerEnabled}
          onChange={autoDial}
        />
        <View style={[layout.row, layout.gap]}>
          <View style={layout.fill}>
            <TimeField label="Calling from" value={v.outboundWindow.start} onChange={start => change({ outboundWindow: { ...v.outboundWindow, start } })} />
          </View>
          <View style={layout.fill}>
            <TimeField label="Until" value={v.outboundWindow.end} onChange={end => change({ outboundWindow: { ...v.outboundWindow, end } })} />
          </View>
        </View>
        <Txt size={13} soft>
          “AI call” keeps to these hours too.
        </Txt>
        <View>
          <Txt size={14} bold>
            Calling days
          </Txt>
          {WEEKDAYS.map((name, day) => (
            <Checkbox
              key={name}
              label={name}
              checked={v.outboundDays.includes(day)}
              onChange={on => change({ outboundDays: on ? [...v.outboundDays, day].sort() : v.outboundDays.filter(d => d !== day) })}
            />
          ))}
        </View>
        {number('firstCallDelayMinutes', 'First call after adding a patient (minutes)')}
        {number('followupLeadMinutes', 'Reminder before a visit (minutes)', '1440 is one day')}
        {number('retryCount', 'More tries when nobody answers')}
        {number('retryGapMinutes', 'Time between tries (minutes)')}
        {number('maxConcurrentCalls', 'Calls at the same time')}
        {number('ringTimeoutSeconds', 'Let the phone ring for (seconds)')}
      </Group>

      <Group title="Incoming calls">
        <Switch
          label="Ring the team first"
          disabled={!v.aiEnabled}
          hint={
            v.aiEnabled
              ? 'At any hour, calls ring for the member the patient is assigned to, or else for everyone who is online. The AI answers when nobody is online, all decline, or the time below is up.'
              : 'Always, while the AI is off.'
          }
          checked={v.ringMemberFirst || !v.aiEnabled}
          onChange={ringMemberFirst => change({ ringMemberFirst })}
        />
        {number('memberRingSeconds', 'Ring the team for (seconds)')}
      </Group>

      <Group title="Every call">
        <Switch label="Record calls" hint="Needed for summaries of calls the team makes." checked={v.recordingEnabled} onChange={recordingEnabled => change({ recordingEnabled })} />
        {number('maxCallMinutes', 'Longest AI call (minutes)')}
      </Group>
    </>
  );
}
