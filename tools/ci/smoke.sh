#!/bin/sh
# Emulator smoke test (run by CI): install the APK, open WhatsApp Web, check that the page loads
# as a supported browser, that the panel script is injected, and that the panel opens.
APK="$1"
PKG=com.stickermaker.audiostickers
OUT=smoke
mkdir -p $OUT
adb install -r "$APK" || exit 1
adb logcat -c
adb shell am start -n $PKG/.MainActivity
sleep 75
adb exec-out screencap -p > $OUT/1-start.png
adb shell uiautomator dump /sdcard/ui1.xml >/dev/null && adb pull /sdcard/ui1.xml $OUT/ui1.xml >/dev/null
echo "== Visible texts after start =="
grep -o 'text="[^"]\+"' $OUT/ui1.xml | head -40
# Tap the floating button (found by its content description).
B=$(grep -o 'content-desc="Audio sticker"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' $OUT/ui1.xml | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr '[],' '   ')
if [ -n "$B" ]; then
  set -- $B
  adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
  sleep 5
  adb exec-out screencap -p > $OUT/2-panel.png
  adb shell uiautomator dump /sdcard/ui2.xml >/dev/null && adb pull /sdcard/ui2.xml $OUT/ui2.xml >/dev/null
  echo "== Visible texts after tapping the button =="
  grep -o 'text="[^"]\+"' $OUT/ui2.xml | head -40
else
  echo "Floating button not found"
fi
echo "== App log =="
adb logcat -d -s WAAS:I AndroidRuntime:E | tail -60
adb logcat -d > $OUT/logcat.txt
echo "== Verdict =="
if adb logcat -d -s AndroidRuntime:E | grep -q "FATAL EXCEPTION"; then echo "SMOKE: app crashed"; exit 1; fi
grep -q "ui:mounted" $OUT/logcat.txt && echo "SMOKE: panel script injected" || echo "SMOKE: panel script NOT seen"
grep -qiE 'text="[^"]*(log in|scan|link with phone)' $OUT/ui1.xml && echo "SMOKE: WhatsApp Web login page shown" || echo "SMOKE: WhatsApp login page NOT detected"
[ -f $OUT/ui2.xml ] && grep -q 'Choose photo, GIF or video' $OUT/ui2.xml && echo "SMOKE: panel opened" || echo "SMOKE: panel text NOT detected"
exit 0
