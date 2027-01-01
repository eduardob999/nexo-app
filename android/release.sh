#!/bin/sh
# Publishes a release: ./release.sh 9 "What changed". The installed apps then update themselves from it (Update.kt).
cd "$(dirname "$0")" || exit 1
N=$1; case $N in ''|*[!0-9]*) echo "usage: ./release.sh <code> [notes]"; exit 2;; esac
./build.sh test && ./build.sh release -Pcode="$N" || exit 1
out=$(mktemp -d) || exit 1
cp app/build/outputs/apk/release/app-release.apk "$out/nexo-controls.apk"
printf '{"code": %s, "sha256": "%s"}\n' "$N" "$(sha256sum "$out/nexo-controls.apk" | cut -d' ' -f1)" > "$out/nexo-update.json"
gh release create "android-$N" "$out/nexo-controls.apk" "$out/nexo-update.json" --title "Nexo 1.$N (Android)" --notes "${2:-Nexo 1.$N}" --target "$(git rev-parse HEAD)" --latest
