import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import type { VoiceOptions, VoiceSettings } from '../../lib/types';
import { Btn, Loaded } from '../../ui/basics';
import { Input, NumberInput, Select, Switch } from '../../ui/fields';
import { Group, SettingsForm } from './form';

const LANGUAGES: Record<string, string> = {
  auto: 'Recognise by itself', 'hi-IN': 'Hindi', 'en-IN': 'English', 'bn-IN': 'Bengali', 'gu-IN': 'Gujarati', 'kn-IN': 'Kannada',
  'ml-IN': 'Malayalam', 'mr-IN': 'Marathi', 'or-IN': 'Odia', 'od-IN': 'Odia', 'pa-IN': 'Punjabi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu',
  'as-IN': 'Assamese', 'ur-IN': 'Urdu', 'ne-IN': 'Nepali', 'kok-IN': 'Konkani', 'ks-IN': 'Kashmiri', 'sd-IN': 'Sindhi', 'sa-IN': 'Sanskrit',
  'sat-IN': 'Santali', 'mni-IN': 'Manipuri', 'brx-IN': 'Bodo', 'mai-IN': 'Maithili', 'doi-IN': 'Dogri',
};
const MODES: Record<string, string> = {
  codemix: 'Hindi and English mixed', transcribe: 'As spoken, in the language’s script', translate: 'Translated to English', verbatim: 'Word for word', translit: 'In Latin letters',
};
const list = (values: string[], names: Record<string, string> = {}) => values.map(value => ({ value, label: names[value] ?? value }));

/** tarun_hi_sales → Tarun, hi, sales */
export const voiceName = (id: string) => {
  const [name, ...rest] = id.split('_');
  return [name[0].toUpperCase() + name.slice(1), ...rest].join(', ');
};
/** The voices of a model, and the chosen one even when it is newer than our list. */
export const voiceOptions = (o: VoiceOptions, model: string, chosen?: string) =>
  [...new Set([...(o.tts.voices[model] ?? []), ...(chosen ? [chosen] : [])])].map(value => ({ value, label: voiceName(value) }));

export function VoiceTab() {
  const saved = useApi<VoiceSettings>('/api/settings/voice');
  const options = useApi<VoiceOptions>('/api/settings/voice/options');
  return (
    <Loaded query={saved}>
      {s => (
        <Loaded query={options}>
          {o => (
            <SettingsForm path="/api/settings/voice" saved={s} defaults={o.defaults}>
              {(v, change) => <Fields v={v} o={o} change={change} />}
            </SettingsForm>
          )}
        </Loaded>
      )}
    </Loaded>
  );
}

function Fields({ v, o, change }: { v: VoiceSettings; o: VoiceOptions; change: (part: Partial<VoiceSettings>) => void }) {
  const [fine, setFine] = useState(false);
  const stt = (part: Partial<VoiceSettings['stt']>) => change({ stt: { ...v.stt, ...part } });
  const llm = (part: Partial<VoiceSettings['llm']>) => change({ llm: { ...v.llm, ...part } });
  const tts = (part: Partial<VoiceSettings['tts']>) => change({ tts: { ...v.tts, ...part } });
  return (
    <>
      <Group title="Speaking" note="Sarvam’s text-to-speech">
        <Select label="Voice" options={voiceOptions(o, v.tts.model, v.tts.speaker)} value={v.tts.speaker} onChange={speaker => tts({ speaker })} />
        <Select label="Model" hint="Each model has voices of its own." options={list(o.tts.models)} value={v.tts.model} onChange={model => tts({ model, speaker: o.tts.voices[model][0] })} />
        <Select label="Language" options={list(o.tts.languages, LANGUAGES)} value={v.tts.languageCode} onChange={languageCode => tts({ languageCode })} />
        <NumberInput label="Speed" hint="1 is normal" limits={o.tts.limits.pace} value={v.tts.pace} onChange={pace => tts({ pace })} />
        <NumberInput label="Pitch" hint="0 is normal" limits={o.tts.limits.pitch} value={v.tts.pitch} onChange={pitch => tts({ pitch })} />
        <NumberInput label="Loudness" hint="1 is normal" limits={o.tts.limits.loudness} value={v.tts.loudness} onChange={loudness => tts({ loudness })} />
        <NumberInput label="Liveliness (temperature)" hint="Higher varies the tone more" limits={o.tts.limits.temperature} value={v.tts.temperature} onChange={temperature => tts({ temperature })} />
      </Group>

      <Group title="Listening" note="Sarvam’s speech-to-text">
        <Select label="Language" options={list(o.stt.languages, LANGUAGES)} value={v.stt.languageCode} onChange={languageCode => stt({ languageCode })} />
        <Select label="Written down" options={list(o.stt.modes, MODES)} value={v.stt.mode} onChange={mode => stt({ mode })} />
        <NumberInput
          label="Pause that ends a turn (ms)"
          hint="Shorter answers faster, but cuts slow speakers off."
          limits={o.stt.limits.silenceDurationMs}
          value={v.stt.silenceDurationMs}
          onChange={silenceDurationMs => stt({ silenceDurationMs })}
        />
        <NumberInput label="Noise filter (0 to 1)" hint="Higher ignores more background noise." limits={o.stt.limits.threshold} value={v.stt.threshold} onChange={threshold => stt({ threshold })} />
        <Input
          label="Special words"
          hint="Names of doctors, medicines or places it should recognise, separated by commas."
          value={v.stt.keyterms.join(',')}
          onChangeText={text => stt({ keyterms: text ? text.split(',') : [] })}
          onBlur={() => stt({ keyterms: v.stt.keyterms.map(k => k.trim()).filter(Boolean) })}
        />
      </Group>

      <Group title="Thinking" note="Sarvam’s chat model">
        <Select label="Model" options={list(o.llm.models)} value={v.llm.model} onChange={model => llm({ model })} />
        <NumberInput label="Creativity (temperature)" hint="Low keeps it to the instructions." limits={o.llm.limits.temperature} value={v.llm.temperature} onChange={temperature => llm({ temperature })} />
        <Select
          label="Reasoning"
          hint={`Off answers fastest. Otherwise the longest reply must be at least ${o.llm.minTokensWithReasoning} tokens.`}
          options={list(o.llm.reasoningEfforts)}
          value={v.llm.reasoningEffort}
          onChange={reasoningEffort => llm({ reasoningEffort })}
        />
        <NumberInput label="Longest reply (tokens)" limits={o.llm.limits.maxTokens} value={v.llm.maxTokens} onChange={maxTokens => llm({ maxTokens })} />
      </Group>

      {fine ? (
        <Group title="Fine tuning">
          <Select label="Listening model" options={list(o.stt.models)} value={v.stt.model} onChange={model => stt({ model })} />
          <Select label="Listening stream" options={list(o.stt.streamTypes)} value={v.stt.streamType} onChange={streamType => stt({ streamType })} />
          <NumberInput label="Sound kept before speech (ms)" limits={o.stt.limits.prefixPaddingMs} value={v.stt.prefixPaddingMs} onChange={prefixPaddingMs => stt({ prefixPaddingMs })} />
          <NumberInput label="Shortest speech (ms)" limits={o.stt.limits.minSpeechDurationMs} value={v.stt.minSpeechDurationMs} onChange={minSpeechDurationMs => stt({ minSpeechDurationMs })} />
          <NumberInput label="Text before speaking starts (characters)" limits={o.tts.limits.minBufferSize} value={v.tts.minBufferSize} onChange={minBufferSize => tts({ minBufferSize })} />
          <NumberInput label="Longest piece spoken at once (characters)" limits={o.tts.limits.maxChunkLength} value={v.tts.maxChunkLength} onChange={maxChunkLength => tts({ maxChunkLength })} />
          <Input label="Hint for the listening model" maxLength={1000} value={v.stt.prompt} onChangeText={prompt => stt({ prompt })} />
          <Switch label="Read numbers and mixed text naturally" checked={v.tts.enablePreprocessing} onChange={enablePreprocessing => tts({ enablePreprocessing })} />
        </Group>
      ) : (
        <Btn title="Fine tuning" onPress={() => setFine(true)} />
      )}
    </>
  );
}
