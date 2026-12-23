#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
sdk=${ANDROID_HOME:-"$HOME/Library/Android/sdk"}
export PATH="$JAVA_HOME/bin:$sdk/build-tools/34.0.0:$PATH"
jar="$sdk/platforms/android-34/android.jar"
src=app/src/main
mkdir -p build dist
out=$(mktemp -d "$PWD/build/training.XXXXXX")
mkdir -p "$out/classes" "$out/assets"
python3 - "$out" <<'PY'
import pathlib,sys
out=pathlib.Path(sys.argv[1])
src=pathlib.Path('app/src/main')
manifest=(src/'AndroidManifest.xml').read_text().replace('<manifest ', '<manifest package="com.ielts.vocabulary.offline" ').replace('android:name=".MainActivity"','android:name="com.ielts.vocabulary.offline.MainActivity"')
(out/'AndroidManifest.xml').write_text(manifest)
html=pathlib.Path('../index.html').read_text().replace('assets/', '').replace('</body>','<script src="app-enhancements.js"></script></body>')
(out/'assets/index.html').write_text(html)
PY
aapt2 compile --dir "$src/res" -o "$out/resources.zip"
aapt2 link -I "$jar" --manifest "$out/AndroidManifest.xml" --min-sdk-version 24 --target-sdk-version 34 --version-code 5 --version-name 1.4.0 --rename-manifest-package com.ielts.vocabulary.practice -o "$out/raw.apk" "$out/resources.zip"
javac -parameters -encoding UTF-8 --release 8 -cp "$jar" -d "$out/classes" "$src/java/com/ielts/vocabulary/offline/MainActivity.java"
java -cp "${R8_JAR:-$sdk/build-tools/34.0.0/lib/d8.jar}" com.android.tools.r8.D8 --min-api 24 --lib "$jar" --output "$out" "$out"/classes/com/ielts/vocabulary/offline/*.class
python3 - "$out" <<'PY'
import pathlib,sys,zipfile
out=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(out/'raw.apk','a') as z:
    z.write(out/'classes.dex','classes.dex')
    for folder in [out/'assets',pathlib.Path('app/src/main/assets'),pathlib.Path('../assets')]:
        for p in folder.rglob('*'):
            if p.is_file() and not p.name.startswith('.'):
                z.write(p,'assets/'+str(p.relative_to(folder)),compress_type=zipfile.ZIP_DEFLATED if p.suffix in ('.js','.css','.html') else zipfile.ZIP_STORED)
PY
zipalign -f 4 "$out/raw.apk" "$out/aligned.apk"
key=dist/practice.keystore
if [[ ! -f "$key" ]]; then
  (umask 077; keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias practice -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Local IELTS Practice")
fi
apk=dist/IELTS-Practice.apk
apksigner sign --ks "$key" --ks-pass pass:android --out "$out/app.apk" "$out/aligned.apk"
apksigner verify --verbose "$out/app.apk"
mv "$out/app.apk" "$apk"
shasum -a 256 "$apk" > "$apk.sha256"
aapt dump badging "$apk" | head -10

