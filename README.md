# Audio Stickers (Android)

An Android app for making **WhatsApp stickers with sound** on your phone. Pick a photo, GIF or video, add a sound (the video's own, an audio file, or a recording) and send it as a sound sticker. You don't need WhatsApp's built-in sound-sticker creator.

> Unofficial. It works by running WhatsApp Web inside the app, so it can break when WhatsApp changes WhatsApp Web.

## Install (on the phone)

1. On your phone, open **<https://github.com/Xuplus/StickerMaker/releases/latest/download/AudioStickers.apk>**. If the repository is private, sign in to GitHub in the browser first.
2. Open the downloaded file. If Android asks, allow your browser to *install unknown apps*, then tap **Install**.
3. Updates: download the same link again and install over the old version. Your WhatsApp link is kept.

## First run: link WhatsApp

The app opens WhatsApp Web, which needs to be linked as one of your devices:

1. On the login page, tap **Log in with phone number** (or *Link with phone number instead*) and enter your number.
2. The page shows an 8-character code. Open **WhatsApp → ⋮ → Linked devices → Link a device → Link with phone number instead** and type the code.
3. Your chats load in the app. Pinch to zoom if the page looks small, or change the width from the menu (see below).

## Make a sticker

1. Tap the green **speaker button**.
2. **Picture:** choose a photo, GIF or video. The square is your sticker:
   - pinch to zoom and drag to move the picture inside it;
   - double-tap, or use the *Fit whole picture* / *Fill the square* buttons, to switch between showing everything (transparent edges) and filling the square;
   - for a video, choose the part you want on the strip of frames under the picture (see *Trimming* below).

   **Effects** (tabs under the square; the square previews them live, ▶ plays the preview, *Reset effects* undoes everything):
   - **Crop:** *Mirror* and *Upside down*, as well as Fit / Fill.
   - **Filters:** B&W, Noir, Old photo, Sad blue, Vivid, Deep fried, Invert, Rainbow (the colours cycle).
   - **Animate:**
     - one motion: Shake, Pulse to sound (the picture throbs with the sound's loud parts), Spin, Wobble, Bounce or Slow zoom;
     - plus any combination of Fade in, Fade out and Fade to B&W.
     - These also work on a still photo, which turns it into an animated sticker.
   - **Text:** classic meme captions at the top and bottom, in white with a black outline; long lines shrink to fit.
   - **Speed** (videos and GIFs): ½× to 3×, and Forward, Reverse or Boomerang (plays forwards and then backwards). If you use the video's own sound, it follows the speed and direction. GIFs preview at the chosen speed and direction.

   ▶ under the square plays the sticker as it will be: the picture with its effects, looping, with the final sound.
3. **Sound:**
   - *Video* uses the clip's own sound.
   - *File* lets you pick any audio, or a video to take its sound from.
   - *Record* uses the microphone.
   - *Search* finds meme sounds on [myinstants.com](https://www.myinstants.com) without downloading anything yourself: ▶ to listen, **Use** to pick one.

   **Sound effects** (tabs under the sound; ▶ next to them plays the processed sound, *Reset sound effects* undoes everything):
   - **Trim:** see *Trimming* below. **⟷ Match picture length** makes the sound exactly as long as the video clip or GIF.
   - **Speed:** ½× to 3×; Forward, Reverse or Boomerang. *Keep the voice pitch* changes only the speed; without it, faster sounds higher and slower sounds deeper, like a tape.
   - **Loop** (with a GIF or video):
     - *Repeat* plays the sound again and again for the whole picture.
     - *Perfect loop* also nudges the sound's speed (usually by a few %) so it fits a whole number of times into the picture, or the picture fits a whole number of times into it. The sound and the picture then line up exactly every time the sticker loops. The note under it says by how much and how many times.
     - With *Off*, *If picture and sound have different lengths* decides: by default a short sound plays over the whole picture, and a longer sound makes the picture loop.
   - **Pitch:** Demon, Deep, High or Chipmunk voice, without changing the length.
   - **Effects:** Bass boosted, Deep fried, Phone call, Next room, Cathedral, Echo, Robot, Wobbly, 8-bit and Old record.
   - **Overlap:** plays 2–8 copies of the sound on top of each other, each starting a little after the one before. The slider sets the time between copies (close together for a crowd, far apart for a canon). *Each copy higher* raises every copy a little more.
   - **Volume:** Fade in, Fade out, and Louder (evens out and boosts quiet sounds without distorting).

   With the video's own sound, its speed and direction follow the picture. Pitch, Effects, Overlap, Volume and *Keep the voice pitch* still apply.
   **Trimming** (video and sound): each cut is a thin line over the strip, so you can see exactly where it falls. Drag it by the green knob *under* the strip, so your finger never covers it; the time shows above the line while you drag. The knob follows your finger without jumping, wherever you grab it. For fine steps, use **−** / **+** next to *start* and *end* (0.05 s each; hold to keep going). Tapping the strip away from the cuts moves the play position.
4. **Create:** the app picks the best size and frame rate that fit WhatsApp's 1 MB limit. Tap **Play with sound** to preview.
5. **Send:**
   - **Send to open chat:** first open the chat in WhatsApp (close the panel with ×), then come back.
   - **Send to «You», then choose chats…:** opens WhatsApp's Forward window so you can pick several chats.
   - **Only save to «You» chat**
   - **Save files to Downloads** saves the `.webp` sticker and `.ogg` sound to `Downloads/AudioStickers`.

While you scroll through the options, a bar at the bottom keeps the next step in reach: **Create sticker**, the progress while it works, then **Send**.

To reuse a sticker later: send it to «You», then in the normal WhatsApp app long-press it and **add it to favourites**.

You can also share a photo, video or audio from your gallery and choose **Make audio sticker**.

**Theme:** Auto (follows the phone's dark mode), Light or Dark. Change it with the button next to × at the top of the panel, or from the long-press menu. It applies to the panel, the app's status and navigation bars, and WhatsApp itself (as long as WhatsApp's own theme setting is *System default*, which it is unless you changed it).

**Long-press** the green button for a menu with these options:
- **Theme…**
- **Page width:** bigger text or more room.
- **Reload**
- **Share debug log:** send this to whoever is helping if something fails.

## Good to know

- **People without sound-sticker support** see "This message is not supported in your version of WhatsApp" until they update WhatsApp. Your own phone may be one of them if sound stickers haven't reached your account yet.
- **The feature is switched on locally.** The app turns on WhatsApp Web's sound-sticker switches in its own session and sends through WhatsApp Web's internal code. That isn't an official API: a WhatsApp update can break it, and it may go against WhatsApp's terms. Use it at your own risk.
- **Everything stays on the phone.** Converting runs on the phone. Nothing is sent anywhere except to WhatsApp.

## How it works

| Part | Where |
|---|---|
| Android app: WhatsApp Web in a WebView presented as desktop Chrome; file picker, mic permission, share target, menu | `android/app/src/main/java/.../MainActivity.kt` |
| Converter: video/GIF/image + audio → animated WebP (≤ 1 MB, WhatsApp EXIF with `sound-sha256`) + Ogg/Opus mono 48 kHz | `android/app/src/main/assets/waas/convert.js` |
| Effects: filters, motions, fades, captions, speed and direction (shared by the live preview and the converter) | `android/app/src/main/assets/waas/effects.js` |
| Sound effects: speed (pitch kept with WSOLA time-stretch), pitch, loop / perfect loop, overlapping copies, filters (Web Audio), fades, loudness | `android/app/src/main/assets/waas/audiofx.js` |
| WhatsApp Web integration: upload the audio, send `stickerMessage` with `stickerAudio`, open Forward | `android/app/src/main/assets/waas/wa.js` |
| Mobile panel | `android/app/src/main/assets/waas/ui.js` |
| Start-up (page width, wait for WhatsApp) and log | `main.js`, `logger.js` |

The scripts are injected into `web.whatsapp.com` before the page's own scripts run.

### Build and tests

Every push runs `.github/workflows/android.yml`, which:
- builds the signed APK and publishes it as the `app-latest` release;
- runs the converter and panel tests (`tools/test/run-tests.js`, headless Chromium);
- can also run an Android emulator smoke test (`tools/ci/smoke.sh`). It only runs when started by hand, because CI emulators are flaky with WhatsApp Web.

Locally: `cd android && ./gradlew assembleRelease`, and `node tools/test/run-tests.js`. The tests need Playwright, ffmpeg and Pillow.

The signing key in `android/keystore/` is committed on purpose, so that every CI build installs as an update over the previous one.

## Credits and license

The meme caption font is [Anton](https://fonts.google.com/specimen/Anton) by Vernon Adams, used under the SIL Open Font License (`android/app/src/main/assets/waas/fonts/OFL-Anton.txt`).

The conversion and WhatsApp Web integration are adapted from [WA-audio-stickers](https://github.com/Shirtep/WA-audio-stickers) by **Shirtep** and its [English fork](https://github.com/vish-4-1/WA-audio-stickers-en) by **vish-4-1**. Both are licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md), and so is this project: **non-commercial use only**.
