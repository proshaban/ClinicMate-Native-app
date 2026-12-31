import { useQuery } from '@tanstack/react-query';
import { Pause, Play, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api';
import { useMe } from '../lib/hooks';
import { CALL_STATUS, CALL_TYPE, QUALITY, showPhone } from '../lib/labels';
import { toast } from '../lib/native';
import { showDateTime, showDuration } from '../lib/time';
import type { CallDetail } from '../lib/types';
import { useNav, useParams } from '../nav';
import Native from '../native/NativeClinic';
import { callerOf, talkedWith } from '../parts/rows';
import { SummaryCard } from '../parts/summaries';
import { Btn, Card, Empty, Facts, IconBtn, LabelBadge, Loaded, Screen, Section, Txt } from '../ui/basics';
import { layout, useColors } from '../ui/theme';

/** Something about it is still going to change. */
const unfinished = (c: CallDetail) => !c.endedAt || c.summaryState === 'pending' || c.summaryState === 'processing';

export default function CallPage() {
  const { id } = useParams<'Call'>();
  const path = `/api/calls/${id}`;
  const call = useQuery({
    queryKey: [path],
    queryFn: () => api<CallDetail>('GET', path),
    refetchInterval: ({ state }) => (state.data && unfinished(state.data) ? 5000 : false),
  });
  return <Screen onRefresh={call.refetch}><Loaded query={call}>{c => <Detail call={c} />}</Loaded></Screen>;
}

function Detail({ call: c }: { call: CallDetail }) {
  const { can } = useMe();
  const nav = useNav();
  const { client, patient } = c;
  return (
    <>
      <View style={layout.gap}>
        <Txt size={24} bold>
          {callerOf(c)}
        </Txt>
        <LabelBadge of={CALL_STATUS[c.status]} />
        <Txt soft>
          {CALL_TYPE[c.type]}, {showDateTime(c.startedAt)}
        </Txt>
        <View style={layout.wrap}>
          {client && can('clients.view') && <Btn small title="Open client" onPress={() => nav.navigate('Client', { id: client.id })} />}
          {patient && can('patients.view') && <Btn small title="Open patient" onPress={() => nav.navigate('Patient', { id: patient.id })} />}
        </View>
      </View>
      <Card>
        <Facts
          items={[
            ['Client', client && (client.name ?? showPhone(client.phone))],
            ['Patient', patient?.name],
            ['Caller’s name', c.callerName],
            ['Purpose', c.purpose],
            ['Talked with', talkedWith(c)],
            ['Length', showDuration(c.durationSeconds)],
            ['Clinic’s number', c.phoneNumber && `${c.phoneNumber.label}, ${c.phoneNumber.number}`],
            ...(c.retryCount ? ([['Try', `${c.retryCount + 1}`]] as [string, string][]) : []),
            ['How it ended', c.hangupCause],
            [
              'Quality',
              c.quality && (
                <View style={styles.quality}>
                  <LabelBadge of={QUALITY[c.quality]} />
                  {c.qualityReason && (
                    <Txt size={14} soft>
                      {c.qualityReason}
                    </Txt>
                  )}
                </View>
              ),
            ],
          ]}
        />
      </Card>
      {c.hasRecording && can('calls.recording') && <Recording id={c.id} />}
      <Section title="Summary">{c.summary ? <SummaryCard summary={c.summary} linked={false} /> : <Empty>{noSummary(c)}</Empty>}</Section>
      <Section title="Transcript">
        <Transcript call={c} />
      </Section>
    </>
  );
}

function noSummary(c: CallDetail): string {
  if (!c.endedAt) return 'The summary is written after the call.';
  if (c.summaryState === 'pending' || c.summaryState === 'processing') return 'The summary is being written. After a team call it waits for the recording.';
  if (c.summaryState === 'failed') return 'The summary could not be written.';
  if (c.summaryState === 'done') return 'The caller’s number was hidden, so there is no client to keep a summary for.';
  return 'Nobody talked, so there is no summary.';
}

type Player = { callId: string | null; loading: boolean; playing: boolean; position: number; duration: number };
const STOPPED: Player = { callId: null, loading: false, playing: false, position: 0, duration: 0 };

function Recording({ id }: { id: string }) {
  const c = useColors();
  const [p, setP] = useState(STOPPED);
  const [width, setWidth] = useState(1);
  useEffect(() => {
    const listening = Native.onPlayer(json => {
      const m = JSON.parse(json);
      if (m.error) toast(m.error);
      setP(m.error || m.callId !== id ? STOPPED : m);
    });
    return () => {
      listening.remove();
      Native.stopRecording();
    };
  }, [id]);
  const done = p.duration ? Math.min(1, p.position / p.duration) : 0;
  return (
    <Section title="Recording">
      <Card style={[layout.row, layout.gap]}>
        <IconBtn
          label={p.playing ? 'Pause' : 'Play'}
          icon={p.playing ? Pause : Play}
          color={c.accent}
          onPress={() => (p.playing ? Native.pauseRecording() : Native.playRecording(id))}
        />
        <View style={layout.fill}>
          <View
            accessibilityRole="adjustable"
            accessibilityLabel="Position in the recording"
            style={styles.track}
            onStartShouldSetResponder={() => p.duration > 0}
            onLayout={e => setWidth(e.nativeEvent.layout.width)}
            onResponderRelease={e => Native.seekRecording(Math.max(0, Math.min(1, e.nativeEvent.locationX / width)) * p.duration)}
          >
            <View pointerEvents="none" style={[styles.bar, { backgroundColor: c.line }]}>
              <View style={[styles.bar, { backgroundColor: c.accent, width: `${done * 100}%` }]} />
            </View>
          </View>
          <Txt size={13} soft>
            {p.loading ? 'Loading…' : p.duration ? `${showDuration(p.position) === '—' ? '0:00' : showDuration(p.position)} of ${showDuration(p.duration)}` : 'Tap to play'}
          </Txt>
        </View>
        <IconBtn label="10 seconds back" icon={RotateCcw} onPress={() => Native.seekRecording(Math.max(0, p.position - 10))} />
      </Card>
    </Section>
  );
}

function Transcript({ call: c }: { call: CallDetail }) {
  const colors = useColors();
  if (!c.transcript?.length) {
    return <Empty>{!c.endedAt ? 'The transcript appears after the call.' : unfinished(c) ? 'Waiting for the recording to be written down.' : 'Nothing was said.'}</Empty>;
  }
  return c.transcript.map((line, i) => {
    const caller = line.role === 'caller';
    return (
      <View
        key={i}
        style={[styles.line, caller ? { alignSelf: 'flex-end', backgroundColor: colors.accentTint, borderColor: colors.accentTint } : { backgroundColor: colors.surface, borderColor: colors.line }]}
      >
        {line.role !== 'speaker' && (
          <Txt size={13} soft>
            {caller ? 'Caller' : 'AI'}
          </Txt>
        )}
        <Txt selectable>{line.text}</Txt>
      </View>
    );
  });
}

const styles = StyleSheet.create({
  quality: { gap: 4 },
  track: { height: 32, justifyContent: 'center' },
  bar: { height: 5, borderRadius: 3 },
  line: { alignSelf: 'flex-start', maxWidth: '88%', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
});
