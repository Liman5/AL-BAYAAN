#!/usr/bin/env bash
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}
: "${sdk:?Configure ANDROID_SDK_ROOT or ANDROID_HOME}"
: "${ALBAYAAN_KEYSTORE:?Set the private release signing keystore path}"
: "${ALBAYAAN_KEYSTORE_PASS:?Set the release signing password as an environment variable}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
out=${1:-"$here/out/al-bayaan.apk"}
scratch=$(mktemp -d)
trap 'rm -r -- "$scratch"' EXIT
mkdir -p "$scratch/classes" "$scratch/dex" "$(dirname -- "$out")"
"$tools/aapt2" compile --dir "$here/res" -o "$scratch/res.zip"
"$tools/aapt2" link -I "$platform" --manifest "$here/AndroidManifest.xml" "$scratch/res.zip" -o "$scratch/resources.apk"
source="$here/src/fr/albayaan/portal/PortalActivity.java"
if [ -n "${ECJ_JAR:-}" ]; then
 java -jar "$ECJ_JAR" -source 8 -target 8 -encoding UTF-8 -classpath "$platform" -d "$scratch/classes" "$source"
else
 javac --release 8 -encoding UTF-8 -cp "$platform" -d "$scratch/classes" "$source"
fi
(cd "$scratch/classes" && zip -q -r "$scratch/classes.jar" .)
"$tools/d8" --min-api 24 --lib "$platform" --output "$scratch/dex" "$scratch/classes.jar"
(cd "$scratch/dex" && zip -q -u "$scratch/resources.apk" classes.dex)
"$tools/zipalign" -p -f 4 "$scratch/resources.apk" "$scratch/aligned.apk"
"$tools/apksigner" sign --ks "$ALBAYAAN_KEYSTORE" --ks-type PKCS12 --ks-key-alias albayaan-portal --ks-pass env:ALBAYAAN_KEYSTORE_PASS  --out "$out" "$scratch/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$out"
"$tools/aapt2" dump badging "$out" | sed -n '1,12p'
