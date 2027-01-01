# Nexo for Android

Nexo itself on the phone. `MainActivity` opens the web app full screen in Chrome (a Trusted Web Activity), so it has the same
sign-in, offline data and pages, and a web release reaches it without an update of the app. Chrome hides its address bar because
<https://eduardob999.github.io/.well-known/assetlinks.json> names this app and its key. That file lives in the repository
`eduardob999.github.io`; without it Nexo still works, with an address bar on top.

What the app adds, all listed on its "Phone settings" screen (`SetupActivity`, `nexo://setup`):

- the Kaji chore timer in the notification bar and as a widget, a "Next up" widget, and one with New card, Voice and Today
- a voice assistant on the side button (`AssistActivity`), described below
- long-press shortcuts on the icon
- Nexo's notifications (`Notes.kt`), sent by the PC to the app instead of to the web copy once the phone allows them
- an alarm that rings on silent, when the PC sends `alarm: ring`
- a browser screen that Nexo can use while it is open (`WebActivity`)
- it updates itself (`Update.kt`, rules in `UpdateCore.kt`)

The widgets read Firestore; the timer document and log entries are the web app's own (`src/modules/kaji/sharedtimer.ts`).
Keep the class name `nexo.MainActivity`: the icon on his home screen points at it.

**A release** is `./release.sh N "notes"`: it builds, and publishes `nexo-controls.apk` together with `nexo-update.json`
(the code and the SHA-256), which the installed apps read once a day and on opening. Without the second file no phone
updates. Every release on this repository must be an app release, since the phones read `releases/latest`. Afterwards set
`ANDROID_LATEST` in `src/androidapp.ts` to N, so Settings offers the update too.

The app installs by itself only with the screen off, no sound playing, no alarm ringing, no chore timer running and none of
its own screens showing. Android installs without asking when the app updates itself and he has once allowed it to install
apps. `-Pemu=true -Pupdate=http://10.0.2.2:8765/` makes a test build read the two files from this PC.

It also has a browser (`WebActivity`), opened from the app or with `nexo://web?url=...` (http and https only). The phone draws the
pages itself. While it is on screen and he is signed in, Nexo can read, press and fill there; a line shows when it does, with a
button to stop it, and the menu has a switch. Commands and answers pass through three sealed documents under
`users/{uid}/phoneweb`, removed when the screen closes. Nexo gets no field's value, cannot fill passwords, codes or cards, and a
press that pays, moves money or deletes waits for Allow. Google's sign-in opens in Chrome, since Google refuses it inside an app.
Plain http pages open, marked Not secure.

The assistant is the phone's ASSIST activity. It listens at once, shows and speaks the answer, and listens again.

- `AssistCore.kt` turns the words into an act, in English, Spanish and Japanese, or passes them on when unsure. `AlarmCore.kt`
  and `When.kt` read the times. When the recogniser's readings disagree on a time, it asks. `AssistCoreTest` is the sentence table.
- An alarm, timer or reminder is first shown large, with steps, "Say it again" and Cancel. It is set after three seconds or on a
  tap, and "no, 9:10" corrects it. With a screen reader it waits for the tap.
- `Hands.kt` does the acts through public intents: clock app, calendar form, dialer, message and mail composers, maps, search,
  apps, torch, volume, music. Nothing is sent and nobody is called without his tap. `Remind.kt` keeps reminders on the phone,
  and rings alarms more than a day ahead, since the clock app takes only the next 24 hours.
- Everything else is one document, `users/{uid}/assist/{id}` (`Turns.kt`, `Line.kt`), answered by the PC while the phone listens
  to that one document: one read per change, no polling. After six seconds without an answer the words can be kept as a card.
- Behind the lock only alarms, timers, reminders, the torch and the like work. The rest asks to unlock.
- Permissions asked when first needed: microphone, contacts (to find a number). Reminders use exact alarms.
- The voice, its recogniser and the text-to-speech engine are the phone's own. The icons are drawn here.
- To try it on a virtual phone: `python3 fakepc.py` answers in the local emulators, and `--es said 'a|b'` on the activity stands
  in for the microphone in `-Pemu=true` builds (`|` between turns, `~` between readings of one turn).

Install: <https://eduardob999.github.io/nexo-app/install.html>, which has the download and the steps (`install.html`).

- `./build.sh test|debug|release [-Pcode=N] [-Pemu=true]`. The tools and the signing key are on the PC, not here. A new
  release needs a higher `code`, and the same key, or the phone refuses the update.
- `-Pemu=true` talks to the local Firebase emulators and signs in a made-up account. `seed.py seed` fills them, `seed.py dump`
  prints what the app wrote.
- A change to the shared timer in the web app has to be made in `TimerCore.kt` too; `TimerCoreTest` holds the examples.
- `WebCore.kt` holds the browser's rules and the sealing, `WebNexo.kt` the line to the PC, `WebHands.kt` the commands and
  `assets/page.js` what runs in the page. The rules and the sealing have a twin on the PC: `WebCoreTest` holds a sealed
  message both sides must reach, so change both together.
- Not checked on his S24 FE: that One UI installs without asking, and that Auto Blocker lets Nexo install at all.
