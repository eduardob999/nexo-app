# Nexo for Android

Nexo itself on the phone. `MainActivity` opens the web app full screen in Chrome (a Trusted Web Activity), so it has the same
sign-in, offline data and pages, and a web release reaches it without an update of the app. Chrome hides its address bar because
<https://eduardob999.github.io/.well-known/assetlinks.json> names this app and its key. That file lives in the repository
`eduardob999.github.io`; without it Nexo still works, with an address bar on top.

What the app adds, all listed on its "Phone settings" screen (`SetupActivity`, `nexo://setup`):

- the Kaji chore timer in the notification bar and as a widget, a "Next up" widget, and one with New card, Voice and Today
- a sheet for the side button, and long-press shortcuts on the icon
- Nexo's notifications (`Notes.kt`), sent by the PC to the app instead of to the web copy once the phone allows them
- an alarm that rings on silent, when the PC sends `alarm: ring`
- a browser screen that Nexo can use while it is open (`WebActivity`)

The widgets read Firestore; the timer document and log entries are the web app's own (`src/modules/kaji/sharedtimer.ts`).
Keep the class name `nexo.MainActivity`: the icon on his home screen points at it. When a release goes out, set
`ANDROID_LATEST` in `src/androidapp.ts` to its code, after the release is up, so Browse offers the update.

Install: <https://github.com/eduardob999/nexo-app/releases/latest/download/nexo-controls.apk>. Android asks once to allow
installing from the browser.

- `./build.sh test|debug|release [-Pcode=N] [-Pemu=true]`. The tools and the signing key are on the PC, not here. A new
  release needs a higher `code`, and the same key, or the phone refuses the update.
- `-Pemu=true` talks to the local Firebase emulators and signs in a made-up account. `seed.py seed` fills them, `seed.py dump`
  prints what the app wrote.
- A change to the shared timer in the web app has to be made in `TimerCore.kt` too; `TimerCoreTest` holds the examples.
