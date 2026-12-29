# Audio Stickers (Android)

*[Leer en español](README.es.md)* · The app is in **English and Spanish** (see *Language* below).

An Android app for making **WhatsApp stickers with sound** on your phone. Pick a photo, GIF or video, add a sound (the video's own, an audio file, or a recording) and send it as a sound sticker. Sound is optional: without one you get a regular (silent) sticker, which can still move. You don't need WhatsApp's built-in sound-sticker creator.

> Unofficial. It works by running WhatsApp Web inside the app, so it can break when WhatsApp changes WhatsApp Web.

## Install (on the phone)

1. On your phone, open **<https://github.com/Xuplus/StickerMaker/releases/latest/download/AudioStickers.apk>**. If the repository is private, sign in to GitHub in the browser first.
2. Open the downloaded file. If Android asks, allow your browser to *install unknown apps*, then tap **Install**.
3. Updates: from version 1.0.11 on, the app checks for a new version by itself (twice a day at most) and offers to install it, with a short *What's new*. You can also check from the panel's **Settings** page (the gear at the top) or the long-press menu (**Check for updates**). For older versions, download the same link again and install over the old one. Your WhatsApp link and your stickers are kept.

### Updates while the repository is private

GitHub hides a private repository's releases from anyone who isn't signed in, and the app isn't signed in, so its update check gets *HTTP 404*. There are two ways to fix it:

- **Make the repository public** (GitHub → *Settings* → *General* → *Danger zone* → *Change visibility*). Nothing else is needed: the app checks the public release.
- **Or give the build a read-only token.** The app then asks GitHub with it.
  1. GitHub → your picture → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → **Generate new token**.
  2. Name it (for example *Audio Stickers updates*), pick an expiration, set *Repository access* to **Only select repositories** → *Xuplus/StickerMaker*.
  3. Under *Permissions* → *Repository permissions*, set **Contents** to **Read-only** (GitHub adds *Metadata: Read-only* by itself). Nothing else.
  4. Generate it and copy it.
  5. In the repository: *Settings* → *Secrets and variables* → *Actions* → **New repository secret**, name **`UPDATE_TOKEN`**, paste the token.
  6. Push anything, or run the *Build app* workflow by hand from the *Actions* tab. Install that build by hand once; from then on it updates itself.

  Good to know: the token is built into the app, so anyone who has the APK could dig it out and use it to read the repository's code and releases (nothing else: it can't change anything). When it expires, make a new one, update the secret, and install the next build by hand.

## First run: link WhatsApp

The app opens WhatsApp Web, which needs to be linked as one of your devices. A **guide** at the bottom of the screen walks you through it and moves on by itself as you go (it takes about a minute):

1. **Step 1:** tap **Log in with phone number** on the login page (the guide circles it in green; **Tap it for me** taps it for you).
2. **Step 2:** choose your country, type the phone number of your WhatsApp and tap **Next**.
3. **Step 3:** the guide shows the 8-character code in big letters, with **Copy code** and **Open WhatsApp**. In WhatsApp, tap **⋮ → Linked devices → Link a device → Link with phone number instead** and type the code. (WhatsApp may also show a notification to enter the code: tapping it works too.) Your WhatsApp can also be on another phone: do the same there.
4. Come back to the app: your chats load, and the guide says **WhatsApp is linked**.

While you type the code in WhatsApp, a **Linking WhatsApp…** notification keeps this app awake in the background (Android would otherwise freeze it, and WhatsApp Web would stay on *Logging in…*). Don't close the app from your recent apps meanwhile. The notification goes away once linked, or after 5 minutes. If WhatsApp still stays on *Logging in…*, the guide says so after about 40 seconds: check *⋮ → Linked devices* in WhatsApp, and tap **Reload WhatsApp** (if the device is listed, it usually finishes then; if not, try again or use the QR code).

**Code not working? Use the QR code** (at the bottom of the guide) explains the other way. If your WhatsApp is on another phone, scan the QR code on this screen with it. If it's on this same phone, WhatsApp can't scan its own screen: take a photo of the QR code with a second phone or tablet, then in WhatsApp on this phone tap **⋮ → Linked devices → Link a device** and point the camera at that photo. Be quick: the QR code changes every few seconds. **Show the QR code** goes back to it from the phone-number screens.

The guide can be made small (**˅**) and brought back from the button at the bottom; it also makes itself small while you type on WhatsApp's page. WhatsApp's page stays fully usable under it. If you open the panel before linking, it says so, and **Show me how** brings the guide back. You can make stickers before linking; you need it to send them. Pinch to zoom if WhatsApp's page looks small, or change the width from Settings (see below). Zooming is only for WhatsApp's page: the sticker panel always opens at its normal size and doesn't zoom (pinching inside the square still frames your picture).

## Make a sticker

1. Tap the green **sticker button**. The panel slides up (to close it, tap ×, use Android's back, or pull its top bar down). It opens on a short welcome: **Choose photo, GIF or video**, **Remix a sticker from this chat** (when a chat is open in WhatsApp) and *Your latest stickers* (tap one to open it in My stickers). The next steps appear as you reach them: *Sound* and *Create* once you have a picture, *Send* once the sticker is made.
2. **Picture:** choose a photo, GIF or video. Pick **several photos at once** for a slideshow (see below). With a chat open in WhatsApp, **Remix a sticker from this chat** starts from a sticker someone sent (see *Remix* below). Once chosen, its name shows at the top with a small **Change** button. The square is your sticker:
   - pinch to zoom and drag to move the picture inside it;
   - double-tap, or use the *Fit whole picture* / *Fill the square* buttons, to switch between showing everything (transparent edges) and filling the square;
   - for a video, choose the part you want on the strip of frames under the picture (see *Trimming* below).

   **Effects** (the tools under the square, all in view at once: tap one to open its options; a dot marks the ones in use. The square previews them live and stays at the top of the screen while you scroll through the options; ▶ plays the preview, *Reset effects* undoes everything, and its message has an **Undo** button):
   - **Crop:** *Mirror* and *Upside down*, as well as Fit / Fill.
   - **Cut out** (photos): **✂ Remove the background** keeps the person, pet or thing in front and makes the rest see-through, like a real sticker. It runs on the phone (Google's ML Kit through Google Play services); the photo is not uploaded. The first time, Play services downloads the tool (a few MB), and the tab shows the progress. Then choose a **White outline** (None, Thin or Thick) and a **Shadow**; both follow the shape. **Take out or bring back parts** adjusts the result (see below). *Back to the original photo* undoes the cut-out. A picture that is already see-through (a PNG, a sticker) gets the outline and shadow straight away.
     - **Take out or bring back parts** (after removing the background): the square shows the whole photo, faded where it was removed. **Take out** removes the person or thing you tap, **Keep only** removes everything else, and **Bring back** returns something faded. So from a photo of two people you can make the sticker of just one. People who stand apart need nothing more; to tell apart people who touch, use **✨ Smart select** (the same optional 20 MB download as in Parts), with **− Smaller** / **Bigger ＋** on the square if it took too little or too much. **Erase** and **Restore** are brushes in three sizes for the details; pinch to zoom in (up to 8×). The undo arrows step through what you do here, *Start again* goes back to the automatic cut-out, and *✓ Done* (or going to another tool) applies it as one undo step. Outline, shadow and moving parts follow. You can adjust it again later, also from My stickers.
   - **Cut out** (GIFs and videos): the same, frame by frame. The panel sends the frames to the app in small batches (a GIF: every frame, or about 12 a second for long fast GIFs; a video: only the trimmed part, 5–12 frames a second, about 60 at most, blended in between; a frame that repeats the one before reuses its mask) and shows *Frame 12 of 48 · about 20 s left*, with *Cancel*; after the first time the tab says about how long it will take before you start. The GIF or video itself is kept as it is, with a mask per frame on top, so a video keeps its own sound and can still be trimmed. Outline and shadow change instantly. If a new trim reaches parts that were not cut out yet, the *Trim* and *Cut out* tabs say so and **✂ Cut out the rest** does just those. *Back to the original GIF/video* removes the cut-out; Undo and My stickers keep it.
   - **Parts** (photos, including each photo of a slideshow): make *part* of a still picture move: a wobbling belly or bum, a talking jaw, a waving arm or tail, bulging eyes, a head that bobs to the beat. Up to 6 parts, each with its own motion. The rest of the picture bends smoothly around them, so nothing tears or leaves holes, or a part can be cut out to move on its own (see *The picture around it* below).
     - **Tap what should move** in the square: an oval appears there. Drag it to move it, its white dots to size and turn it (or pinch on it). *＋ Add a part* adds another; the chips at the top pick which one you are editing.
     - **✨ Smart select** (optional, a one-time 20 MB download offered in the tab): the part takes the exact shape of what you tap instead of an oval. Tap a hand and you get the hand; **Bigger ＋** / **− Smaller** on the square step through the shapes around it (hand → arm → whole person). Not quite right? Tap outside the shape to add that bit, or inside it to take it away; **↶** takes back the last tap. *✓ Done* when it looks right. The part also knows where it is attached (a wrist, a neck), so *Swing* turns it around that joint. *✨ Smart shape* in the part's settings fine-tunes it later. The picture is looked at once when you open the tab (a few seconds); after that each tap takes a moment. It all runs on the phone and works offline; the photo is not uploaded.
     - **Motion:** *Jiggle* (wobbles like jelly), *Bounce* (hops and squashes as it lands), *Swing* (turns around the yellow dot: put it on the shoulder, neck or base of the tail), *Pulse* (grows and shrinks), *Stretch* (gets longer from the yellow dot; *Shorter instead* squashes it: a jaw, a blink), *Shake* (trembles) and *Wave* (a wave runs along it: hair, a flag, noodle arms). Drag the **arrow** to set the direction and how far it moves.
     - **The picture around it:** *〰 Bends along* (the picture around the part stretches with it, as above) or **✂ Cut out**: the part moves on its own, like a paper cut-out, over the picture, and nothing around it stretches. The gap it leaves behind is filled in from what is around it (a wall, the sky, a room), so a hand can wave hard without dragging the arm and background along. Filling in takes a moment the first time (the tab says *Filling in the gap… 40%*; the preview shows a smoother fill meanwhile) and is done again only when the shape changes. Standing still, the picture looks exactly as before. Cut-outs look best with ✨ Smart select (or the brush), so the cut follows the outline of the hand; *Soft edge* then sets how softly its edge fades into what's behind it, and Amount is never held back. Cut-out parts show ✂ in the chips at the top.
     - **When:** *Steady* (with a speed, rounded so the loop has no jump), *On the beat* (kicks on the hits of your sound), *With the sound* (follows its loudness: Stretch on a jaw makes it talk) or *On extra sounds* (kicks each time one of your extra sounds starts). *Opposite timing* makes a part move against another one: two cheeks, two eyes.
     - **Pinch to zoom** for precision: pinch the picture away from the part to zoom in (up to 8×) and drag to look around. Only the view changes, never the sticker's framing. *🔍 Zoom out* on the square goes back, and leaving the tab does too.
     - **Amount** (up to 500%) and **Soft edge**: how far it moves, and how gently the movement fades into the rest of the picture. If a part is asked to move so far that the picture would tear, it is held back, and the tab says so.
     - **✋ Act it out:** while the preview plays, press the part and move your finger. The part copies your movement, in time with the sound, and repeats it in every loop. Press again to redo it.
     - **🖌 Paint more / ⌫ Paint less:** brush to add more of the picture to the part (an arm sticking out of the oval) or to keep something still (a hand holding the belly). *Back to the plain oval* drops the painting.
     - Parts stay on the same spot of the picture when you reframe it, cut it out or add an outline. *✓ Done* on the square (or Android's back) puts away *Add a part*, *Act it out* or the brush.
   - **Filters:** B&W, Noir, Old photo, Sad blue, Vivid, Deep fried, Invert, Rainbow (the colours cycle).
   - **Animate:**
     - one motion: Shake, Pulse to sound (the picture throbs with the sound's loud parts), Spin, Wobble, Bounce or Slow zoom;
     - plus any combination of Fade in, Fade out and Fade to B&W.
     - These also work on a still photo, which turns it into an animated sticker.
   - **Text:** classic meme captions at the top and bottom, in white with a black outline; long lines shrink to fit.
   - **Speed** (videos and GIFs): ½× to 3×, and Forward, Reverse or Boomerang (plays forwards and then backwards). If you use the video's own sound, it follows the speed and direction. GIFs preview at the chosen speed and direction.

   ▶ under the square plays the sticker as it will be: the picture with its effects, looping, with the final sound.

   **Slideshow:** pick several photos at once (up to 20), or tap *＋ Add more photos for a slideshow* under a photo. The photos share the sticker's length, which is the length of the sound.
   - The strip under the square shows them in order. Tap one to frame it in the square (each photo keeps its own framing); ◀ ▶ move it, *Remove* takes it out, **+** adds more.
   - Each photo can have its own **moving parts**: select it in the strip, then use the *Parts* tab (there, ▶ plays just that photo). Photos with parts show 〰 in the strip.
   - The **Slides** tab chooses the **Transition** (Cut, Fade, Slide or Pop) and when the photo changes: *Even* (the same time each) or *On the beat* (on the strongest hits of the sound, near the even times).
3. **Sound:**
   - *Video* uses the clip's own sound.
   - *File* lets you pick any audio, or a video to take its sound from.
   - *Record* uses the microphone.
   - *None* (or no sound at all) makes a regular, silent sticker. *How long it lasts* sets its length (*Auto* picks one). A photo without moving parts or an *Animate* effect becomes a still sticker; a video plays without its sound.
   - *Search* finds meme sounds on [myinstants.com](https://www.myinstants.com) without downloading anything yourself: ▶ to listen, **Use** to pick one.
     - **YouTube** (above the search box): search for videos, or just paste a link (with *Meme sounds* chosen too; a link that starts at a moment starts there). Tap a video to hear it right there, slide to the moment you want and tap **Use from 0:42**. The sound around that moment (15 seconds before, 45 after) goes to the trimmer, already starting there, to choose the exact part. **Use** next to a video takes it from the start. For an extra sound, choose how much of it (1 to 10 s) and it is added as it is. Only the parts you listen to or use are downloaded, so long videos are as quick as short ones. No account needed. Live videos, and those YouTube only shows signed in, can't be used. YouTube changes often, so this may stop working until an update; its terms and the rights to the sound are up to you.

   **Sound effects** (the tools under the sound; ▶ next to them plays the processed sound, *Reset sound effects* undoes everything):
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

   **Extra sounds:** once there is a sound, the *Extra sounds* card puts short sounds on top of it at exact moments (a vine boom on the punchline, a laugh at the end). The sound you chose above is the background.
   - The line is the sticker's sound. Tap it to put the marker where you want a sound, then **＋ Add a sound at …** and pick a *File*, *Record* or *Search* a meme sound. Silence at the start and end of the added sound is cut off, and the marker moves to its end, ready for the next one.
   - Drag a sound along the line to move it; it snaps to the start, the marker and the ends of the other sounds. Tap one to select it: ◀ ▶ nudge it by 0.05 s, *Move to the marker*, *Volume* (0–200%), *▶ Hear it* (plays from just before), *Remove*.
   - Overlapping sounds stack in rows. *Background volume* turns the background down under them. Up to 12 extra sounds.
   **Trimming** (video and sound): each cut is a thin line over the strip, so you can see exactly where it falls. Drag it by the green knob *under* the strip, so your finger never covers it; the time shows above the line while you drag. The knob follows your finger without jumping, wherever you grab it. For fine steps, use **−** / **+** next to *start* and *end* (0.05 s each; hold to keep going). Tapping the strip away from the cuts moves the play position.
4. **Create:** the app picks the best size and frame rate that fit WhatsApp's 1 MB limit. Tap **Play with sound** to preview. **Sticker details** (above the button) holds the pack name, the author and *Accurate video frames* (slower; use it if a video sticker looks jerky).
5. **Send** (appears once the sticker is made, as a list):
   - **Send to open chat:** first open the chat in WhatsApp (close the panel with ×), then come back.
   - **Send to «You», then choose chats…:** opens WhatsApp's Forward window so you can pick several chats.
   - **Only save to «You» chat**
   - **Save files to Downloads** saves the `.webp` sticker and `.ogg` sound (if it has one) to `Downloads/AudioStickers`.
   - **Add to a WhatsApp pack** (with a WhatsApp that takes packs with sounds) puts the sticker in one of your packs, which live in WhatsApp's own sticker tray (see *Packs* below). It doesn't need WhatsApp Web to be linked.

**Undo / Redo** (the arrows at the top of the panel) go back and forward through your changes: picture, framing, effects, sound, trims, extra sounds, cut-out, moving parts. A short message says what was undone. Messages about something you removed or reset (*Effects reset*, *Part removed*, *Background removed*…) have their own **Undo** button.

The phone gives a light tick when you pick an option, and a short buzz when a sticker is ready or sent (if *touch feedback* is on in the phone's settings).

**My stickers** (the grid button at the top): every sticker you create is kept on the phone, newest first, with what it was made from.
- Tap one to play it, send it again (to the open chat or to several chats), save its files, or **Edit again**: it opens in the panel exactly as you left it. Creating it again right after a change updates the same entry, unless it was already sent.
- **Press and hold** a sticker for quick actions: send it to the open chat or to several chats, *Edit again*, or *Delete*.
- *Delete from My stickers* asks first (at the bottom of the screen, with *Cancel* apart), then removes it from the list; copies already sent in WhatsApp stay, and so does its copy in any pack.

**Packs: your stickers in WhatsApp's own sticker tray.** With WhatsApp 2.26.48.10 or newer, the app can add packs of your stickers straight into WhatsApp, sounds included, the official way sticker apps do. They then show in the sticker tray of every chat, ready to send, and you don't need WhatsApp Web for them. The **Packs** tab of My stickers has them:
- **New pack**: give it a name, then **Add stickers** and tap the ones you want. A pack holds 3 to 30 stickers, each up to 10 seconds (longer ones are greyed out and say why).
- **Add to WhatsApp** gets each sticker ready the way WhatsApp wants it, then opens WhatsApp's own *Add sticker pack* window: tap **Add** there. Big stickers are made lighter (WhatsApp takes 500 KB at most), and still photos get a short animation so they fit in a pack of moving stickers. This takes a few seconds per sticker; the pack's page shows the progress, with **Stop**.
- To send one, open a chat in WhatsApp, tap the sticker button, pick the pack and tap a sticker. It plays with its sound in the chat.
- Tap a sticker in a pack to change its emoji (WhatsApp uses it to suggest stickers), make it the pack's icon, move it earlier or later, or take it out (its message has **Undo**). Then **Update in WhatsApp** sends the changes; stickers already prepared aren't made again. If WhatsApp still shows the old pack, close its sticker tray and open it again.
- A sticker's page, its press-and-hold menu and the *Send* step all have **Add to a WhatsApp pack**. If that pack is already in WhatsApp, it's updated there straight away; a new pack gets added once it has 3 stickers.
- Up to 10 packs. **Delete pack** removes it here; WhatsApp drops it when it next checks (you can also remove it in WhatsApp). The stickers stay in My stickers.
- With WhatsApp and WhatsApp Business both installed, the app asks which one; *Add to the other WhatsApp too* puts the pack in the other one. With an older WhatsApp, the Packs tab says which version it needs, and **Update WhatsApp** opens its store page.

**Remix:** the **In this chat** tab of My stickers lists the stickers in the open chat (a speaker marks sound stickers). Tap one to play it with its sound, **Remix it** to open its picture and sound in the panel (then change anything and send your version), or *Keep in My stickers*. Only stickers WhatsApp has loaded show up: scroll up in the chat to load older ones.

While you scroll through the options, a bar at the bottom keeps the next step in reach: **Create sticker**, the progress while it works, then **Send**.

To reuse a sticker later: put it in a pack (above), or send it to «You», then in the normal WhatsApp app long-press it and **add it to favourites**.

You can also share a photo, video or audio from your gallery and choose **Make audio sticker**.

**Language:** Auto (follows the phone's language), English or Español. Change it on the panel's **Settings** page or from the long-press menu (**Language…**). The panel, the app's menus and messages, and the update's *What's new* follow it. Changing it reloads WhatsApp (a few seconds); if you are making a sticker, the panel asks first, because what isn't created yet is lost.

**Theme:** Auto (follows the phone's dark mode), Light or Dark. Change it on the panel's **Settings** page (the gear at the top), or from the long-press menu. It applies to the panel, the app's status and navigation bars, and WhatsApp itself (as long as WhatsApp's own theme setting is *System default*, which it is unless you changed it).

**Long-press** the green button for a menu with these options (the panel's **Settings** page has the language, the theme, *Page width*, *Reload WhatsApp*, *Check for updates*, *Share debug log* and *About* too):
- **Theme…**
- **Page width…:** bigger text or more room.
- **Reload WhatsApp**
- **Check for updates**
- **Share debug log:** send this to whoever is helping if something fails.
- **About**
- **Language…**

## Good to know

- **People without sound-sticker support** see "This message is not supported in your version of WhatsApp" until they update WhatsApp. Your own phone may be one of them if sound stickers haven't reached your account yet.
- **The feature is switched on locally.** The app turns on WhatsApp Web's sound-sticker switches in its own session and sends through WhatsApp Web's internal code. That isn't an official API: a WhatsApp update can break it, and it may go against WhatsApp's terms. Use it at your own risk.
- **Everything stays on the phone.** Converting, the cut-out, smart select and My stickers all run on the phone. The app only talks to WhatsApp, to myinstants.com when you search sounds, to YouTube when you use a sound from there, to GitHub to check for updates, and to Hugging Face once if you download smart select's model.
- **Cut-out needs Google Play services** (on almost every Android phone). Without it, the *Cut out* tab only appears for pictures that are already see-through.
- **My stickers lives in the app's storage**, and so do your packs. Uninstalling the app (or clearing its data) deletes them, and WhatsApp then drops the packs too. Updating keeps them.
- **Packs are WhatsApp's official way** for apps to add stickers, so they keep working when WhatsApp Web changes. If WhatsApp refuses a pack, the pack's page says why; share the debug log if it isn't clear.

## How it works

| Part | Where |
|---|---|
| Android app: WhatsApp Web in a WebView presented as desktop Chrome; file picker, mic permission, share target, menu | `android/app/src/main/java/.../MainActivity.kt` |
| Converter: video/GIF/image/slideshow + audio (and extra sounds mixed on top) → animated WebP (≤ 1 MB, WhatsApp EXIF with `sound-sha256`) + Ogg/Opus mono 48 kHz | `android/app/src/main/assets/waas/convert.js` |
| Effects: filters, motions, fades, captions, speed and direction (shared by the live preview and the converter); outline and shadow for cut-outs | `android/app/src/main/assets/waas/effects.js` |
| Moving parts: soft regions, motions and rhythms, and the warp that bends the picture (WebGL, with a plain fallback), shared by the preview and the converter; cut-out parts drawn as pieces over the picture, with the gap behind them filled in (PatchMatch, like «content-aware fill») | `android/app/src/main/assets/waas/parts.js` |
| Smart select: EdgeTAM ("segment anything" for phones) on ONNX Runtime Web, in a worker, or on the page itself where the WebView will not start one (`ort/ort-page.js`, built by `tools/make-ort-page.js`); the model is downloaded once by the app (pinned revision, SHA-256 checked) and served to the page like the other assets | `android/app/src/main/assets/waas/smart.js`, `waas/ort/`, `MainActivity.kt` (`smartModel`) |
| Slideshow timing and transitions (shared by the preview and the converter) | `android/app/src/main/assets/waas/slides.js` |
| My stickers (IndexedDB: the stickers, their projects and source files) | `android/app/src/main/assets/waas/library.js` |
| Background removal: ML Kit subject segmentation on the phone, called from the panel through the app | `MainActivity.kt` (`cutout`, `cutoutMasks`) |
| GIF/video cut-out: per-frame masks, saved compressed, drawn with outline and shadow in the preview and the sticker | `matte.js` |
| Sticker packs: WhatsApp's official way for apps to add packs (a content provider WhatsApp reads, and its *Add sticker pack* intent); the panel makes each sticker fit WhatsApp's pack rules (512 px WebP ≤ 500 KB, Ogg Opus ≤ 10 s, 96 px tray icon) and the app keeps the files | `StickerPacks.kt`, `MainActivity.kt` (`pack*`), `waas/packs.js` |
| Update check and install from the GitHub release | `android/app/src/main/java/.../Updater.kt` |
| Sound effects: speed (pitch kept with WSOLA time-stretch), pitch, loop / perfect loop, overlapping copies, filters (Web Audio), fades, loudness | `android/app/src/main/assets/waas/audiofx.js` |
| WhatsApp Web integration: upload the audio, send `stickerMessage` with `stickerAudio`, open Forward; list the open chat's stickers and download (and decrypt) them for remixing | `android/app/src/main/assets/waas/wa.js` |
| Mobile panel | `android/app/src/main/assets/waas/ui.js` |
| Languages: every text goes through `WAAS.T("…")`; the Spanish texts | `i18n.js`, `i18n-es.js` |
| Linking guide on WhatsApp Web's login page | `link.js` |
| Start-up (page width, wait for WhatsApp) and log | `main.js`, `logger.js` |

The scripts are injected into `web.whatsapp.com` before the page's own scripts run.

### Build and tests

Every push runs `.github/workflows/android.yml`, which:
- builds the signed APK and publishes it as the `app-latest` release;
- runs the converter and panel tests (`tools/test/run-tests.js`, headless Chromium);
- can also run an Android emulator smoke test (`tools/ci/smoke.sh`). It only runs when started by hand, because CI emulators are flaky with WhatsApp Web.

Locally: `cd android && ./gradlew assembleRelease`, and `node tools/test/run-tests.js`. The tests need Playwright, ffmpeg and Pillow. The smart select tests also need the model: `tools/test/get-smart-model.sh` downloads it to `tools/test/.cache/smart` (or `SMART_DIR`).

The signing key in `android/keystore/` is committed on purpose, so that every CI build installs as an update over the previous one.

## Credits and license

The meme caption font is [Anton](https://fonts.google.com/specimen/Anton) by Vernon Adams, used under the SIL Open Font License (`android/app/src/main/assets/waas/fonts/OFL-Anton.txt`).

Smart select runs [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT, bundled: `android/app/src/main/assets/waas/ort/NOTICE.txt`) with [EdgeTAM](https://github.com/facebookresearch/EdgeTAM) by Meta (Apache 2.0, [ONNX export by onnx-community](https://huggingface.co/onnx-community/EdgeTAM-ONNX), downloaded on request).

The conversion and WhatsApp Web integration are adapted from [WA-audio-stickers](https://github.com/Shirtep/WA-audio-stickers) by **Shirtep** and its [English fork](https://github.com/vish-4-1/WA-audio-stickers-en) by **vish-4-1**. Both are licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md), and so is this project: **non-commercial use only**.
