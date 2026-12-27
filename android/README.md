# Nexo for Android

Nexo itself on the phone. `MainActivity` opens the web app full screen in Chrome (a Trusted Web Activity), so it has the same
sign-in, offline data and pages, and a web release reaches it without an update of the app. Chrome hides its address bar because
<https://eduardob999.github.io/.well-known/assetlinks.json> names this app and its key. That file lives in the repository
`eduardob999.github.io`; without it Nexo still works, with an address bar on top.

What the app adds, all listed on its "Phone settings" screen (`SetupActivity`, `nexo://setup`):

- the Kaji chore timer in the notification bar and as a widget, a "Next up" widget, and one with New card, Voice and Today
- a sheet for the side button that listens at once: an alarm is set in the clock app (`AlarmCore.kt`, English, Spanish and
  Japanese, only the next occurrence of a time), anything else opens a new card with the words (`?add=1#say=`)
- long-press shortcuts on the icon
- Nexo's notifications (`Notes.kt`), sent by the PC to the app instead of to the web copy once the phone allows them
- an alarm that rings on silent, when the PC sends `alarm: ring`
- a browser screen that Nexo can use while it is open (`WebActivity`)

The widgets read Firestore; the timer document and log entries are the web app's own (`src/modules/kaji/sharedtimer.ts`).
Keep the class name `nexo.MainActivity`: the icon on his home screen points at it. When a release goes out, set
`ANDROID_LATEST` in `src/androidapp.ts` to its code, after the release is up, so Browse offers the update.

It also has a browser (`WebActivity`), opened from the app or with `nexo://web?url=...` (http and https only). The phone draws the
pages itself. While it is on screen and he is signed in, Nexo can read, press and fill there; a line shows when it does, with a
button to stop it, and the menu has a switch. Commands and answers pass through three sealed documents under
`users/{uid}/phoneweb`, removed when the screen closes. Nexo gets no field's value, cannot fill passwords, codes or cards, and a
press that pays, moves money or deletes waits for Allow. Google's sign-in opens in Chrome, since Google refuses it inside an app.
Plain http pages open, marked Not secure.

Install: <https://eduardob999.github.io/nexo-app/install.html>, which has the download and the steps (`install.html`).

- `./build.sh test|debug|release [-Pcode=N] [-Pemu=true]`. The tools and the signing key are on the PC, not here. A new
  release needs a higher `code`, and the same key, or the phone refuses the update.
- `-Pemu=true` talks to the local Firebase emulators and signs in a made-up account. `seed.py seed` fills them, `seed.py dump`
  prints what the app wrote.
- A change to the shared timer in the web app has to be made in `TimerCore.kt` too; `TimerCoreTest` holds the examples.
- `WebCore.kt` holds the browser's rules and the sealing, `WebNexo.kt` the line to the PC, `WebHands.kt` the commands and
  `assets/page.js` what runs in the page. The rules and the sealing have a twin on the PC: `WebCoreTest` holds a sealed
  message both sides must reach, so change both together.
