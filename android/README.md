# Nexo controls

A small Android app beside the web app: the Kaji chore timer in the notification bar and as a home screen widget, a "Next up"
widget, a widget with New card, Voice and Today, and a sheet the side button can open. It also rings like an alarm clock when the PC
sends `alarm: ring`, before a web step that runs out. Everything it shows, web pages apart, comes from
Firestore; its timer document and log entries are the web app's own (`src/modules/kaji/sharedtimer.ts`).

It also has a browser (`WebActivity`), opened from the app or with `nexo://web?url=...` (http and https only). The phone draws the
pages itself. While it is on screen and he is signed in, Nexo can read, press and fill there; a line shows when it does, with a
button to stop it, and the menu has a switch. Commands and answers pass through three sealed documents under
`users/{uid}/phoneweb`, removed when the screen closes. Nexo gets no field's value, cannot fill passwords, codes or cards, and a
press that pays, moves money or deletes waits for Allow. Google's sign-in opens in Chrome, since Google refuses it inside an app.
Plain http pages open, marked Not secure.

Install: <https://github.com/eduardob999/nexo-app/releases/latest/download/nexo-controls.apk>. Android asks once to allow
installing from the browser.

- `./build.sh test|debug|release [-Pcode=N] [-Pemu=true]`. The tools and the signing key are on the PC, not here. A new
  release needs a higher `code`, and the same key, or the phone refuses the update.
- `-Pemu=true` talks to the local Firebase emulators and signs in a made-up account. `seed.py seed` fills them, `seed.py dump`
  prints what the app wrote.
- A change to the shared timer in the web app has to be made in `TimerCore.kt` too; `TimerCoreTest` holds the examples.
- `WebCore.kt` holds the browser's rules and the sealing, `WebNexo.kt` the line to the PC, `WebHands.kt` the commands and
  `assets/page.js` what runs in the page. The rules and the sealing have a twin on the PC: `WebCoreTest` holds a sealed
  message both sides must reach, so change both together.
