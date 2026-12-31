# ClinicMate for Android

The phone app for a clinic that uses ClinicMate, the AI voice receptionist. It does what the web portal does, and the clinic's calls ring on the phone: patients, visits, calls, doctors, the team, and all settings of the AI.

React Native (TypeScript) for the screens, Kotlin for the calls. Android 8 and newer. It needs a running ClinicMate backend.

## Build and install

Needs Node 24, pnpm 12, JDK 17 and the Android SDK (`ANDROID_HOME`).

```sh
pnpm install
pnpm apk                                  # builds release/ClinicMate.apk
adb install -r release/ClinicMate.apk     # a phone connected by USB, with USB debugging on
```

The APK can also be sent to a phone and opened there.

| Command | What it does |
|---|---|
| `pnpm apk` | The signed app, `release/ClinicMate.apk` |
| `pnpm start`, `pnpm android` | Development on a connected phone |
| `pnpm lint`, `pnpm typecheck` | Checks |

A development build and the release have different keys. Uninstall one before installing the other.

### The signing key

Android updates an app only when the new version has the same key. The key is **not in git**:

- `android/release.keystore`
- `android/signing.properties`, with its password:

  ```
  storeFile=release.keystore
  alias=clinicmate
  password=…
  ```

Keep a copy of both files somewhere safe. If they are lost, everybody has to uninstall the app before a new version can be installed.

### A new version

In `android/app/build.gradle`, raise `versionCode` by one and set `versionName`. Then run `pnpm apk` and install the new APK over the old one.

### Firebase

The build needs `android/app/google-services.json`, which is not in git: Firebase console, **Project settings, Your apps**, the app `com.fewpercents.clinicmate`. The backend needs the service account of the same Firebase project in `FIREBASE_SERVICE_ACCOUNT`.

### Another backend

The backend's address is `API_URL` in `android/app/build.gradle`. For a single build: `cd android && ./gradlew :app:assembleRelease -PapiUrl=https://example.com`. The app is then in `android/app/build/outputs/apk/release`. The release accepts only `https`.

## Calls

Switch to **Online** at the top. From then on calls ring on the phone at any hour, also when the app is closed or the phone is locked. It stays that way until you switch it off or log out.

**Call back**, next to every call in the history, rings the caller from the clinic's number. The caller need not be a patient yet. The **Dialer** tab beside the history calls any number the same way, and finds people by name (742 for Shaban) or number, among the clients and the phone's own contacts. The contacts never leave the phone; the call history and the call screen show a saved name before the clinic's. While a call is being set up the screen says **Calling**, and **Ringing** once the network reports that the other phone rings. Numbers of other countries start with `+`; whether they can be called depends on the clinic's Plivo account. Emergency and short numbers do not work.

| Button | What it does |
|---|---|
| Receive | You talk to the caller. The other phones stop ringing. |
| Cut | Stops the ringing on your phone only. When everybody has cut, the AI answers. |
| Transfer to AI | While it rings: the AI answers at once. During a call: you leave, and the AI goes on with the caller. Hidden while the AI is off. |

- A call starts on the earpiece; the speaker, Bluetooth or a headset can be chosen. Held to the ear, the screen goes dark, and the sound moves from the speaker to the earpiece.
- **More, Calls on this phone** lists what the phone has to allow. Xiaomi, Oppo, Vivo, Realme and others also need **Autostart** on, and the battery set to **No restrictions**.
- After **Force stop** in the phone's settings, Android gives the app no push messages until it is opened again. Some phones do the same when an app is swiped away.

## How it works

- An incoming call sends a push message through Firebase. It only wakes the app, which then connects to the backend and learns who is calling.
- A ringing or running call lives in a foreground service, so it goes on without the screens. They use Android's own Telecom system, which keeps them apart from SIM calls.
- A login lasts 90 days and is renewed while the app is in use. A new password ends it at once. Its token is encrypted with a key from the Android Keystore.
- To spare the battery, only the page on screen asks the server for news, once a minute and when a call starts or ends. Nothing is asked while the app is in the background.
- The dashboard and the first patients and calls are kept on the phone, encrypted, so that the app opens with them. They are not used after 24 hours, and deleted on logout.
- Menus and buttons follow the permissions of the signed-in person. The backend enforces them.
- All times are Indian time, whatever the phone's time zone.
- Sarvam and Plivo keys never belong here: an admin enters them under Settings, API keys.

| Folder | Contents |
|---|---|
| `src/screens` | The screens |
| `src/parts` | Forms, rows and the settings tabs |
| `src/ui` | Buttons, fields, colours |
| `src/lib` | Requests, types, texts, time |
| `src/native` | What the screens can ask of the Kotlin side |
| `android/app/src/main/java/com/fewpercents/clinicmate/call` | Calls: connection, sound, ringing, the call screen |

`CallCenter.kt` holds the state of the calls. Its messages with the backend are described in the backend's `src/lib/memberCalls.ts`.
