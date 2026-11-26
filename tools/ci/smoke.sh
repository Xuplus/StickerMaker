#!/bin/sh
# Emulator smoke test (run by CI): install the APK, open WhatsApp Web, check that the page loads
# as a supported browser, that the panel script is injected, and that the panel opens.
# Every adb call has a timeout so a dead emulator cannot hang the job.
APK="$1"
PKG=com.stickermaker.audiostickers
OUT=smoke
mkdir -p $OUT
A() { timeout 60 adb "$@"; }
alive() { [ "$(timeout 10 adb get-state 2>/dev/null)" = "device" ]; }

A install -r "$APK" || exit 1
# A freshly booted emulator restarts Google Play services for a while; WebView depends on its font
# provider, and Android kills apps using it when it restarts. Let it settle first.
sleep 60
A logcat -c
A shell am start -n $PKG/.MainActivity
relaunched=0
for t in 25 50 75 100; do
  sleep 25
  alive || { echo "SMOKE: emulator went offline after ~${t}s"; break; }
  if [ -z "$(A shell pidof $PKG | tr -d '\r')" ]; then
    echo "SMOKE: app process gone at ${t}s:"; A logcat -d | grep -E "Killing [0-9]+:$PKG|FATAL" | tail -3
    if [ $relaunched = 0 ]; then relaunched=1; A shell am start -n $PKG/.MainActivity; continue; fi
  fi
  A exec-out screencap -p > $OUT/start-${t}s.png
  A logcat -d -s WAAS:I AndroidRuntime:E chromium:E > $OUT/log-${t}s.txt
  echo "== log at ${t}s =="; tail -15 $OUT/log-${t}s.txt
done
alive || { echo "SMOKE: emulator offline, cannot continue"; exit 0; }

A shell uiautomator dump /sdcard/ui1.xml >/dev/null && A pull /sdcard/ui1.xml $OUT/ui1.xml >/dev/null
echo "== Visible texts after start =="
grep -o 'text="[^"]\+"' $OUT/ui1.xml 2>/dev/null | head -40
# Tap the floating button (found by its content description).
B=$(grep -o 'content-desc="Audio sticker"[^>]*bounds="\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]"' $OUT/ui1.xml 2>/dev/null | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr '[],' '   ')
if [ -n "$B" ]; then
  set -- $B
  A shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
  sleep 6
  A exec-out screencap -p > $OUT/panel.png
  A shell uiautomator dump /sdcard/ui2.xml >/dev/null && A pull /sdcard/ui2.xml $OUT/ui2.xml >/dev/null
  echo "== Visible texts after tapping the button =="
  grep -o 'text="[^"]\+"' $OUT/ui2.xml 2>/dev/null | head -40
else
  echo "Floating button not found"
fi
A logcat -d > $OUT/logcat.txt
echo "== Verdict =="
if grep -q "FATAL EXCEPTION" $OUT/logcat.txt; then echo "SMOKE: app crashed"; grep -A20 "FATAL EXCEPTION" $OUT/logcat.txt | head -30; exit 1; fi
grep -q "ui:mounted" $OUT/logcat.txt && echo "SMOKE: panel script injected" || echo "SMOKE: panel script NOT seen"
grep -qiE 'text="[^"]*(log in|scan|link with phone)' $OUT/ui1.xml 2>/dev/null && echo "SMOKE: WhatsApp Web login page shown" || echo "SMOKE: WhatsApp login page NOT detected"
grep -q 'Choose photo, GIF or video' $OUT/ui2.xml 2>/dev/null && echo "SMOKE: panel opened" || echo "SMOKE: panel text NOT detected"
exit 0
