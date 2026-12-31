import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';
import { mayUseMic, readSetup, type Setup } from '../lib/native';
import Native from '../native/NativeClinic';
import { Badge, Btn, Card, Screen, Txt } from '../ui/basics';
import { layout } from '../ui/theme';

/** Makers whose phones close apps in the background unless told otherwise. */
const STRICT = /xiaomi|redmi|poco|oppo|vivo|iqoo|realme|oneplus|huawei|honor|samsung|tecno|infinix|itel/i;

/** What the phone has to allow, so that calls ring when the app is not on screen. */
export default function PhonePage() {
  const [setup, setSetup] = useState<Setup>();
  const read = useCallback(async () => setSetup(await readSetup()), []);
  useEffect(() => {
    void read();
    // Coming back from the phone's settings
    const watch = AppState.addEventListener('change', state => {
      if (state === 'active') void read();
    });
    return () => watch.remove();
  }, [read]);
  if (!setup) return <Screen>{null}</Screen>;

  const step = (done: boolean, title: string, why: string, allow: () => void) => (
    <Card style={layout.gap}>
      <Txt bold>{title}</Txt>
      <Txt soft>{why}</Txt>
      {done ? <Badge tone="good">Allowed</Badge> : <Btn kind="primary" title="Allow" onPress={allow} />}
    </Card>
  );
  return (
    <Screen onRefresh={read}>
      <Txt>While you are online, calls ring here, also when ClinicMate is closed. For that, the phone has to allow:</Txt>
      {step(setup.mic, 'Microphone', 'So that the caller hears you.', () => void mayUseMic().then(read))}
      {step(setup.notifications, 'Notifications', 'Incoming calls appear as one.', async () => {
        const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        if (answer === 'never_ask_again') Native.openSetting('app');
        await read();
      })}
      {step(setup.fullScreen, 'Calls on the lock screen', 'Shows who is calling when the phone is locked.', () => Native.openSetting('fullScreen'))}
      {step(setup.battery, 'No battery limits', 'Otherwise the phone may let ClinicMate sleep while a call comes in.', () => Native.openSetting('battery'))}
      {STRICT.test(setup.maker) && (
        <Card style={layout.gap}>
          <Txt bold>Also on {setup.maker} phones</Txt>
          <Txt soft>
            In the app’s settings, turn on “Autostart” and set the battery to “No restrictions” if you find them there. Under other permissions, allow showing on the lock screen.
          </Txt>
          <Btn title="Open the app’s settings" onPress={() => Native.openSetting('app')} />
        </Card>
      )}
      <Txt soft size={14}>
        Some phones stop an app completely when it is swiped away from the recent apps, and “Force stop” always does. Calls then ring again only after you open ClinicMate.
      </Txt>
    </Screen>
  );
}
