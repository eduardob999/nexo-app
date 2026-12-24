#!/bin/sh
# Builds the app on this PC: ./build.sh test | debug | release [-Pcode=N] [-Pemu=true]
# seed.py fills the local test database that -Pemu=true builds use.
cd "$(dirname "$0")" || exit 1
D="$HOME/.local/share/android-build"; export JAVA_HOME="$D/jdk" ANDROID_HOME="$D/sdk"
cp "$HOME/.config/nexo/android/google-services.json" app/ || exit 1
t=$1; shift
case $t in test) t=testDebugUnitTest;; debug) t=assembleDebug;; release) t=assembleRelease;; esac
exec "$D/gradle-9.9.4/bin/gradle" --console=plain -q "$t" "$@"
