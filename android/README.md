# Nexo controls

A small Android app beside the web app: the Kaji chore timer in the notification bar and as a home screen widget, a "Next up"
widget, a widget with New card, Voice and Today, and a sheet the side button can open. It also rings like an alarm clock when the PC
sends `alarm: ring`, before a web step that runs out. Everything it shows comes from
Firestore; its timer document and log entries are the web app's own (`src/modules/kaji/sharedtimer.ts`).

Install: <https://github.com/eduardob999/nexo-app/releases/latest/download/nexo-controls.apk>. Android asks once to allow
installing from the browser.

- `./build.sh test|debug|release [-Pcode=N] [-Pemu=true]`. The tools and the signing key are on the PC, not here. A new
  release needs a higher `code`, and the same key, or the phone refuses the update.
- `-Pemu=true` talks to the local Firebase emulators and signs in a made-up account. `seed.py seed` fills them, `seed.py dump`
  prints what the app wrote.
- A change to the shared timer in the web app has to be made in `TimerCore.kt` too; `TimerCoreTest` holds the examples.
