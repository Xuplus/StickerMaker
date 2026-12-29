// Mobile panel: full-screen sheet (Shadow DOM) on top of WhatsApp Web.
// Picture (photo, GIF or video) + sound (video's own, audio file or mic recording) -> sticker with sound,
// then send it through WhatsApp Web. No innerHTML anywhere: WhatsApp Web enforces Trusted Types.
(() => {
  const WAAS = (window.WAAS = window.WAAS || {});
  const P = window.WAAS_PLATFORM || {};
  const log = (lvl, ev, data) => (WAAS.log ? WAAS.log(lvl, ev, data) : console.log(ev, data));
  const bridge = () => window.WAASAndroid || null;
  // Every text people see goes through T (i18n.js): English here, Spanish when the panel is in Spanish.
  const T = WAAS.T || ((s, ...a) => (a.length ? String(s).replace(/\{(\d)\}/g, (m, i) => a[i]) : s));

  const STEP = 0.05;        // fine-tune step (seconds)
  const MIN_LEN = 0.3;      // shortest clip
  const DEFAULT_LEN = 10;   // initial clip length when a file is opened
  const MAX_RECORD = 60;    // seconds of mic recording

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: system-ui, -apple-system, Roboto, "Segoe UI", sans-serif; -webkit-tap-highlight-color: transparent; }
  /* Design tokens. Grouped look: a grey page with white cards (black page, dark grey cards at night).
     --fill is the quiet background of secondary controls; --accent the one colour that means «act here». */
  .sheet { --page:#f2f2f7; --card:#ffffff; --elev:#ffffff; --fill:rgba(118,118,128,.12); --fill2:rgba(118,118,128,.22); --swoff:rgba(120,120,128,.24);
           --fg:#111214; --muted:#6c6c70; --line:rgba(60,60,67,.16); --accent:#008069; --accent-fg:#ffffff; --tint:rgba(0,128,105,.11); --ink:#006654;
           --err:#d70015; --warn:#8a5300; --warn-bg:#fff3dc; --sel:rgba(0,128,105,.14); --chk1:#d4d4d8; --chk2:#f1f1f3; --dim:rgba(242,242,247,.78);
           --wave:#6c6c70; --shadow:0 10px 30px rgba(0,0,0,.14), 0 1px 3px rgba(0,0,0,.08); --hud:rgba(28,28,30,.92); --bg:var(--card);
           position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--page); color: var(--fg); font-size: 16px; line-height: 1.35; color-scheme: light; }
  .sheet.dark { --page:#000000; --card:#1c1c1e; --elev:#636366; --fill:rgba(118,118,128,.24); --fill2:rgba(118,118,128,.36); --swoff:rgba(120,120,128,.36);
           --fg:#f5f5f7; --muted:#98989f; --line:rgba(84,84,88,.6); --accent:#21c063; --accent-fg:#04140b; --tint:rgba(33,192,99,.16); --ink:#21c063;
           --err:#ff6961; --warn:#ffd08a; --warn-bg:rgba(255,159,10,.16); --sel:rgba(33,192,99,.2); --chk1:#2c2c2e; --chk2:#1c1c1e; --dim:rgba(0,0,0,.66);
           --wave:#aeaeb2; --shadow:0 10px 30px rgba(0,0,0,.6); --hud:rgba(58,58,60,.95); color-scheme: dark; }

  /* The panel is a sheet: it slides up, and the top bar can be pulled down to close it. */
  .sheet.enter { animation: sheetin .42s cubic-bezier(.2,.85,.3,1); }
  .sheet.leave { transform: translateY(100%) !important; transition: transform .28s cubic-bezier(.4,0,1,1) !important; }
  @keyframes sheetin { from { transform: translateY(100%); } to { transform: none; } }
  .grab { position: absolute; top: 5px; left: 50%; width: 36px; height: 5px; margin-left: -18px; border-radius: 3px; background: var(--fill2); pointer-events: none; }
  header { touch-action: none; user-select: none; }
  /* Navigation bar: the separator only appears once the content scrolls under it. */
  header { display: flex; align-items: center; gap: 0; height: 54px; padding: 0 4px 0 16px; flex: none; position: relative; background: var(--page);
           box-shadow: 0 .5px 0 transparent; transition: box-shadow .2s; }
  .sheet.scrolled header { box-shadow: 0 .5px 0 var(--line); }
  header h1 { font-size: 17px; font-weight: 650; letter-spacing: -.01em; margin: 0; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  header.sub { padding-left: 4px; }
  .x, .ibtn { border: none; background: none; color: var(--accent); font-size: 24px; line-height: 1; width: 44px; height: 44px; border-radius: 22px; padding: 0;
           display: inline-flex; align-items: center; justify-content: center; flex: none; }
  .x:active, .ibtn:active, .ibtn.open { background: var(--fill); }
  .ibtn:disabled { opacity: .3; background: none; }
  .x .ic { width: 30px; height: 30px; padding: 8px; border-radius: 50%; background: var(--fill); color: var(--muted); stroke-width: 2.6; }
  svg.ic { width: 22px; height: 22px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  button svg.ic { pointer-events: none; }
  .chip { font-size: 12px; padding: 3px 9px; border-radius: 12px; background: var(--fill); color: var(--muted); white-space: nowrap; margin-right: 4px; }
  .chip.ok { color: var(--accent); }

  /* Action sheet: choices slide up from the bottom; Cancel sits apart. */
  .asheet { position: absolute; inset: 0; z-index: 8; }
  .asback { position: absolute; inset: 0; background: rgba(0,0,0,.38); opacity: 0; transition: opacity .25s; }
  .asheet.on .asback { opacity: 1; }
  .aswrap { position: absolute; left: 10px; right: 10px; bottom: 10px; transform: translateY(115%); transition: transform .32s cubic-bezier(.2,.85,.3,1); }
  .asheet.on .aswrap { transform: none; }
  .asc, .asb.cancel { background: var(--card); border-radius: 18px; overflow: hidden; }
  .sheet.dark .asc, .sheet.dark .asb.cancel { background: #2c2c2e; }
  .ash { padding: 14px 18px 12px; text-align: center; font-size: 13px; color: var(--muted); line-height: 1.35; }
  .ash b { display: block; color: var(--fg); font-size: 15px; font-weight: 650; margin-bottom: 2px; }
  .asb { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 56px; padding: 10px 16px; border: none; border-radius: 0; background: none; color: var(--accent); font-size: 17px; font-weight: 500; }
  .asb .ic { width: 20px; height: 20px; }
  .asc > * + * { box-shadow: 0 -.5px 0 var(--line); }
  .asb:active:not(:disabled) { transform: none; background: var(--fill); }
  .asb.cancel { margin-top: 8px; font-weight: 650; }

  /* Settings */
  .group { margin: 4px 0 22px; }
  .group .gh { font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .03em; margin: 0 16px 7px; }
  .group .gf { margin: 7px 16px 0; font-size: 13px; }
  .set .slist, .lib .slist { background: var(--card); }
  .srow.danger .si { color: var(--err); }
  .preview.big { width: 232px; height: 232px; }
  .lcard { background: var(--card); border-radius: 22px; padding: 18px 16px 14px; margin-top: 4px; }
  .set .srow .si, .lib .slist .srow:not(.main) .si { background: var(--fill); }
  .sitem { padding: 12px 14px; }
  .sitem.about b { display: block; font-size: 16px; margin-bottom: 4px; }
  .sitem.about p { margin: 6px 0 0; color: var(--muted); font-size: 14px; line-height: 1.4; }
  @keyframes pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: none; } }
  @keyframes fadein { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

  /* My stickers */
  .lgrid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .ltile { position: relative; aspect-ratio: 1; border: none; border-radius: 16px; padding: 8px; overflow: hidden;
           background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 16px 16px; }
  .ltile img { display: block; width: 100%; height: 100%; object-fit: contain; }
  .ltile .snd { position: absolute; left: 6px; top: 6px; display: inline-flex; align-items: center; padding: 3px 5px; border-radius: 9px; background: rgba(0,0,0,.55); color: #fff; }
  .ltile .snd .ic { width: 14px; height: 14px; }
  .ltile .spin { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--muted); font-size: 13px; }
  .ltabs { margin: 0 0 14px; }
  .ltile .len { position: absolute; right: 6px; bottom: 6px; font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 9px; background: rgba(0,0,0,.55); color: #fff; font-variant-numeric: tabular-nums; }
  .lhead { margin: 2px 4px 10px; }
  /* Packs (into WhatsApp) */
  .pico { display: inline-flex; flex: none; width: 46px; height: 46px; border-radius: 12px; overflow: hidden; align-items: center; justify-content: center;
          background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 12px 12px; color: var(--muted); position: relative; }
  .pico img { width: 100%; height: 100%; object-fit: contain; }
  .pico .ic { width: 24px; height: 24px; }
  .phead { display: flex; align-items: center; gap: 12px; }
  .phead .pico { width: 56px; height: 56px; }
  .phead b { display: block; font-size: 17px; overflow: hidden; text-overflow: ellipsis; }
  .ltile .emo { position: absolute; left: 5px; top: 4px; font-size: 18px; line-height: 1; filter: drop-shadow(0 1px 1px rgba(0,0,0,.4)); }
  .ltile .pick { position: absolute; right: 6px; top: 6px; width: 24px; height: 24px; border-radius: 50%; border: 2px solid #fff; background: rgba(0,0,0,.25);
                 display: inline-flex; align-items: center; justify-content: center; color: transparent; }
  .ltile .pick .ic { width: 14px; height: 14px; }
  .ltile.sel { box-shadow: inset 0 0 0 3px var(--accent); }
  .ltile.sel .pick { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .ltile.inpack, .ltile.cant { opacity: .38; }
  .ltile.inpack .pick { background: var(--muted); border-color: var(--muted); color: #fff; }
  .ltile.cant .pick { display: none; }
  .egrid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; padding: 0 10px 12px; }
  .eb { font-size: 28px; min-height: 52px; border: none; border-radius: 12px; background: none; }
  .eb.on { background: var(--tint); }
  input.pname { width: 100%; box-sizing: border-box; }
  .pjob { margin-top: 12px; }
  .empty { text-align: center; padding: 56px 20px 24px; }
  .empty .ic { width: 56px; height: 56px; color: var(--muted); stroke-width: 1.6; }
  .empty b { display: block; margin: 14px 0 6px; font-size: 20px; font-weight: 700; }
  .danger { color: var(--err) !important; }
  .confirm { display: flex; align-items: center; gap: 8px; text-align: left; padding: 12px 14px; border-radius: 14px; background: var(--card); font-size: 15px; animation: fadein .2s; }

  /* Short message, like a heads-up display. */
  .toast { position: absolute; left: 50%; bottom: 92px; transform: translate(-50%, 8px); z-index: 6; max-width: 88%; padding: 11px 18px; border-radius: 16px;
           background: var(--hud); color: #fff; font-size: 15px; font-weight: 500; box-shadow: var(--shadow); pointer-events: none; opacity: 0;
           transition: opacity .2s, transform .25s cubic-bezier(.2,.8,.3,1); text-align: center; -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); }
  .toast.on { opacity: 1; transform: translate(-50%, 0); }

  /* Page and cards */
  .body { flex: 1; overflow-y: auto; padding: 6px 16px 32px; overscroll-behavior: contain; }
  section { background: var(--card); border-radius: 20px; padding: 16px; margin: 0 0 16px; transition: opacity .25s; }
  section.off { opacity: .45; pointer-events: none; }
  h2 { margin: 0 0 12px; font-size: 20px; font-weight: 700; letter-spacing: -.015em; display: flex; align-items: center; gap: 10px; }
  h2 .n { display: inline-flex; width: 24px; height: 24px; border-radius: 50%; background: var(--accent); color: var(--accent-fg); align-items: center; justify-content: center;
          font-size: 13px; font-weight: 700; letter-spacing: 0; flex: none; }
  section.off h2 .n { background: var(--fill2); color: var(--muted); }
  .muted { color: var(--muted); font-size: 14px; line-height: 1.4; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 10px 0; }
  .grow { flex: 1; }
  .pane { margin-top: 14px; animation: fadein .2s ease-out; }
  .stack > * + * { margin-top: 10px; }

  /* Buttons. One filled button for the main action; tinted for the next most likely; grey for the rest. */
  button { font: inherit; cursor: pointer; transition: transform .14s ease, opacity .15s, background-color .2s, color .2s, box-shadow .2s; }
  button:active:not(:disabled) { transform: scale(.97); }
  button:disabled { opacity: .4; cursor: default; }
  .big { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 52px; padding: 12px 18px; border-radius: 16px; border: none;
         background: var(--accent); color: var(--accent-fg); font-weight: 600; font-size: 17px; letter-spacing: -.01em; }
  .big .ic { width: 22px; height: 22px; }
  .big.alt { background: var(--tint); color: var(--ink); border: none; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 16px; border-radius: 20px; border: none;
         background: var(--fill); color: var(--fg); font-size: 15px; font-weight: 500; }
  .btn .ic { width: 18px; height: 18px; }
  .btn.on { background: var(--accent); color: var(--accent-fg); }
  .link { display: inline-flex; align-items: center; gap: 6px; border: none; background: none; color: var(--accent); font-size: 15px; font-weight: 500; padding: 10px 0; min-height: 40px; text-align: left; }
  .link .ic { width: 18px; height: 18px; }
  .ok { color: var(--accent); }
  .rec { width: 72px; height: 72px; border-radius: 50%; border: none; background: #ff3b30; color: #fff; font-size: 13px; font-weight: 700; letter-spacing: .04em;
         box-shadow: 0 0 0 3px var(--card), 0 0 0 6px var(--fill2); flex: none; }
  .rec.live { border-radius: 22px; transform: scale(.86); animation: pulse 1.2s infinite; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 3px var(--card), 0 0 0 10px rgba(255,59,48,.28); } }

  /* Segmented control: a grey track with a raised thumb that slides to the choice. */
  .seg { position: relative; display: flex; width: 100%; padding: 2px; border-radius: 11px; background: var(--fill); overflow: hidden; }
  .seg::before { content: ""; position: absolute; top: 2px; bottom: 2px; left: 0; width: var(--sw, 0); transform: translateX(var(--sx, 0)); border-radius: 9px; background: var(--elev);
          box-shadow: 0 3px 8px rgba(0,0,0,.12), 0 1px 1px rgba(0,0,0,.06); opacity: var(--so, 0); transition: transform .3s cubic-bezier(.3,.8,.25,1), width .3s cubic-bezier(.3,.8,.25,1), opacity .15s; }
  .seg.still::before { transition: none; }
  .seg button { position: relative; z-index: 1; flex: 1; min-width: 0; min-height: 36px; border: none; border-radius: 9px; padding: 7px 4px; background: none; color: var(--fg); font-size: 14px; font-weight: 500;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .seg button:active:not(:disabled) { transform: none; opacity: .6; }
  .seg button.on { font-weight: 650; }
  .seg:not(.synced) button.on { background: var(--elev); box-shadow: 0 3px 8px rgba(0,0,0,.12); }
  .seg button:disabled { opacity: .35; }
  .seg.sm button { font-size: 13px; padding: 7px 2px; }

  /* On/off options: a row with a switch. */
  .tlist { margin-top: 6px; }
  .tgl { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px; padding: 8px 0; border: none; border-radius: 0; background: none; color: var(--fg); font-size: 16px; text-align: left; }
  .tgl + .tgl { box-shadow: 0 -.5px 0 var(--line); }
  .tgl:active:not(:disabled) { transform: none; }
  .tgl > .ic { color: var(--accent); width: 22px; height: 22px; }
  .tgl .tl { flex: 1; min-width: 0; }
  .tgl .tl small { display: block; color: var(--muted); font-size: 13px; margin-top: 1px; }
  .tgl .sw { position: relative; flex: none; width: 51px; height: 31px; border-radius: 16px; background: var(--swoff); transition: background-color .25s; }
  .tgl .sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff;
          box-shadow: 0 3px 8px rgba(0,0,0,.15), 0 1px 1px rgba(0,0,0,.08); transition: transform .3s cubic-bezier(.3,.8,.25,1); }
  .tgl.on .sw { background: var(--accent); }
  .sheet.dark .tgl.on .sw { background: #30d158; }
  .tgl.on .sw::after { transform: translateX(20px); }
  .tgl:active:not(:disabled) .sw::after { width: 33px; }
  .tgl.on:active:not(:disabled) .sw::after { transform: translateX(14px); }
  input[type=checkbox] { -webkit-appearance: none; appearance: none; position: relative; flex: none; width: 51px !important; height: 31px !important; margin: 0; border-radius: 16px;
          background: var(--swoff); transition: background-color .25s; cursor: pointer; }
  input[type=checkbox]::after { content: ""; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff;
          box-shadow: 0 3px 8px rgba(0,0,0,.15); transition: transform .3s cubic-bezier(.3,.8,.25,1); }
  input[type=checkbox]:checked { background: var(--accent); }
  input[type=checkbox]:checked::after { transform: translateX(20px); }

  video { display: block; width: 100%; max-height: 300px; background: #000; border-radius: 12px; }
  .preview { display: block; margin: 0 auto; width: 200px; height: 200px; object-fit: contain; border-radius: 18px;
             background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 20px 20px; }

  /* Trimmer: the cut is a thin line over the strip; you hold the knob under the strip, so the finger never hides the cut. */
  .track { position: relative; height: 52px; margin: 16px 16px 34px; background: var(--fill2); border-radius: 8px; touch-action: none; user-select: none; }
  .track.audio { height: 60px; background: var(--card); box-shadow: inset 0 0 0 1px var(--line); }
  .track canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; border-radius: 8px; }
  .track .dim { position: absolute; top: 0; bottom: 0; background: var(--dim); pointer-events: none; }
  .track .dim.l { left: 0; border-radius: 8px 0 0 8px; }
  .track .dim.r { right: 0; border-radius: 0 8px 8px 0; }
  .track .selr { position: absolute; top: -2px; bottom: -2px; border-top: 3px solid var(--accent); border-bottom: 3px solid var(--accent); pointer-events: none; }
  .track .ph { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.55); border-radius: 1px; pointer-events: none; }
  .track .cut { position: absolute; top: -6px; bottom: -6px; width: 0; pointer-events: none; }
  .track .cut::before { content: ""; position: absolute; top: 0; bottom: 0; left: -2px; width: 4px; border-radius: 2px; background: var(--accent); box-shadow: 0 0 0 1px rgba(0,0,0,.2); }
  .track .knob { position: absolute; top: calc(100% + 2px); left: -16px; width: 32px; height: 26px; border-radius: 0 0 13px 13px; background: var(--accent); pointer-events: auto;
          display: flex; align-items: center; justify-content: center; gap: 3px; box-shadow: 0 2px 6px rgba(0,0,0,.18); }
  .track .knob i { width: 2px; height: 10px; border-radius: 1px; background: var(--accent-fg); opacity: .8; }
  .track .bubble { position: absolute; bottom: calc(100% + 6px); left: 0; transform: translateX(-50%); padding: 4px 9px; border-radius: 9px; background: var(--hud); color: #fff;
          font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; transition: opacity .15s; }
  .track .cut.drag .bubble { opacity: 1; }
  .track .cut.drag::before { width: 4px; background: var(--fg); }
  .trow { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 2px; }
  .stp { display: flex; align-items: center; gap: 2px; }
  .stp button { width: 36px; height: 36px; border-radius: 18px; border: none; background: var(--fill); color: var(--fg); font-size: 20px; line-height: 1; padding: 0; touch-action: manipulation; }
  .tv { min-width: 58px; text-align: center; font-variant-numeric: tabular-nums; font-size: 15px; line-height: 1.15; }
  .tv small { display: block; font-size: 11px; color: var(--muted); }
  .tv.mid { font-weight: 650; }

  /* Text fields */
  input[type=text], input[type=search], select { width: 100%; min-height: 44px; padding: 10px 14px; border-radius: 12px; border: none; background: var(--fill); color: var(--fg);
          font: inherit; font-size: 16px; outline: none; transition: box-shadow .15s; }
  input[type=search] { flex: 1; min-width: 0; border-radius: 22px; }
  input[type=text]:focus, input[type=search]:focus, select:focus { box-shadow: 0 0 0 2px var(--accent); }
  input::placeholder { color: var(--muted); }
  label.f { display: block; margin: 12px 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
  details { margin: 0 0 12px; }
  summary { color: var(--accent); font-size: 15px; font-weight: 500; padding: 8px 0; list-style-position: inside; }
  .bar { height: 6px; background: var(--fill2); border-radius: 3px; overflow: hidden; margin-top: 12px; }
  .bar > div { height: 100%; width: 0; background: var(--accent); border-radius: 3px; transition: width .25s; }
  .status { font-size: 15px; margin: 10px 0 0; min-height: 20px; }
  .status:empty { margin: 0; min-height: 0; }
  .status.err { color: var(--err); font-weight: 600; }
  .muted.err { color: var(--err); }
  .result { text-align: center; margin-top: 14px; animation: fadein .25s ease-out; }
  .result .muted { margin-top: 4px; }
  /* Things to watch out for: a soft amber callout. */
  .note { color: var(--warn); background: var(--warn-bg); font-size: 14px; line-height: 1.4; padding: 10px 12px; border-radius: 12px; }
  .note:empty { display: none; }

  /* The square: what is inside it is the sticker. */
  .crop { position: relative; width: 100%; max-width: 340px; aspect-ratio: 1 / 1; margin: 4px auto 8px; overflow: hidden; border-radius: 22px;
          touch-action: none; user-select: none; background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 20px 20px;
          box-shadow: inset 0 0 0 2px var(--accent); }
  .crop > canvas.slc { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
  .crop > video, .crop > img, .crop > canvas.gifc { position: absolute; display: block; max-width: none; max-height: none; border-radius: 0; background: transparent; pointer-events: none; }
  .crop .grid { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .2s;
          background:
            linear-gradient(to right, transparent calc(33.333% - 1px), rgba(255,255,255,.85) calc(33.333% - 1px), rgba(255,255,255,.85) 33.333%, transparent 33.333%, transparent calc(66.666% - 1px), rgba(255,255,255,.85) calc(66.666% - 1px), rgba(255,255,255,.85) 66.666%, transparent 66.666%),
            linear-gradient(to bottom, transparent calc(33.333% - 1px), rgba(255,255,255,.85) calc(33.333% - 1px), rgba(255,255,255,.85) 33.333%, transparent 33.333%, transparent calc(66.666% - 1px), rgba(255,255,255,.85) calc(66.666% - 1px), rgba(255,255,255,.85) 66.666%, transparent 66.666%); }
  .crop.active .grid { opacity: 1; }
  .crop .hint { position: absolute; left: 12px; right: 12px; bottom: 12px; text-align: center; font-size: 13px; color: #fff; background: rgba(0,0,0,.5);
          -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border-radius: 12px; padding: 6px 10px; pointer-events: none; transition: opacity .4s; }
  .crop .zoom { position: absolute; top: 12px; left: 12px; font-size: 12px; font-weight: 600; color: #fff; background: rgba(0,0,0,.5); border-radius: 10px; padding: 3px 9px; pointer-events: none; opacity: 0; transition: opacity .2s; }
  .crop.active .zoom { opacity: 1; }
  .crop .cap { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
  .crop.cutting > :not(.ce, .phint, .pdone, .psize, .pzoom) { visibility: hidden !important; }
  .crop .phint { top: 12px; bottom: auto; }
  .crop .pdone, .crop .psize button, .crop .pzoom { display: inline-flex; align-items: center; gap: 5px; min-height: 38px; padding: 8px 14px; border-radius: 19px; border: none;
          font-size: 14px; font-weight: 600; white-space: nowrap; box-shadow: 0 2px 8px rgba(0,0,0,.3); }
  .crop .pdone .ic, .crop .psize .ic, .crop .pzoom .ic { width: 17px; height: 17px; stroke-width: 2.4; }
  .crop .pdone { position: absolute; right: 12px; bottom: 12px; background: var(--accent); color: var(--accent-fg); }
  .crop .psize { position: absolute; left: 12px; bottom: 12px; display: flex; gap: 6px; }
  .crop .psize button, .crop .pzoom { background: rgba(0,0,0,.55); color: #fff; -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
  .crop .psize button { padding: 8px 11px; }
  .crop .psize button:disabled { opacity: .35; }
  .crop .pzoom { position: absolute; left: 12px; bottom: 12px; padding: 8px 12px; }
  .nowrap { flex-wrap: nowrap; }

  /* Slideshow strip */
  .slstrip { display: flex; gap: 8px; overflow-x: auto; padding: 8px 2px 2px; scrollbar-width: none; }
  .slstrip::-webkit-scrollbar { display: none; }
  .slth { position: relative; flex: none; width: 58px; height: 58px; padding: 0; border-radius: 12px; border: none; overflow: hidden; background: var(--fill); }
  .slth.on { box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--accent); }
  .slth img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .slth .mv { position: absolute; right: 3px; bottom: 3px; display: inline-flex; padding: 1px 3px; border-radius: 8px; background: var(--accent); color: var(--accent-fg); }
  .slth .mv .ic { width: 14px; height: 14px; }
  .slth .no { position: absolute; left: 3px; top: 3px; font-size: 11px; line-height: 16px; min-width: 16px; padding: 0 4px; border-radius: 8px; background: rgba(0,0,0,.6); color: #fff; }
  .slth.add { box-shadow: inset 0 0 0 1.5px var(--fill2); color: var(--accent); background: none; display: inline-flex; align-items: center; justify-content: center; }
  .sltools { margin: 8px 0 2px; flex-wrap: nowrap; }
  .sltools .btn { padding: 6px 12px; flex: none; }

  /* Extra sounds */
  .lay { margin-top: 18px; padding-top: 14px; border-top: .5px solid var(--line); }
  .lay h3 { font-size: 17px; font-weight: 650; margin: 0; flex: 1; }
  .ltrack { position: relative; margin-top: 10px; border-radius: 12px; background: var(--fill); touch-action: none; user-select: none; overflow: hidden; height: 40px; cursor: pointer; }
  .ltrack > canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; opacity: .32; }
  .lclip { position: absolute; height: 24px; min-width: 12px; border-radius: 7px; padding: 0 7px; background: var(--accent); color: var(--accent-fg); font-size: 11px; font-weight: 600; line-height: 24px;
           white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
  .lclip.sel { box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--fg); z-index: 1; }
  .lclip.out { opacity: .35; }
  .lcur { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--fg); pointer-events: none; }
  .lcur::before { content: ""; position: absolute; top: 0; left: -5px; border: 6px solid transparent; border-top-color: var(--fg); }
  .lplay { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--err); pointer-events: none; display: none; }
  .lscale { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-top: 4px; font-variant-numeric: tabular-nums; }
  .lsel { margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: var(--fill); animation: fadein .2s ease-out; }
  .lsel .btn { background: var(--card); }
  .lsel .name { font-weight: 650; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nudge { display: flex; align-items: center; gap: 6px; }
  .nudge .btn { padding: 6px 12px; }
  .nudge .val { min-width: 62px; text-align: center; font-variant-numeric: tabular-nums; }

  .smartcard { margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: var(--tint); }
  .smartcard > b { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
  .smartcard > b .ic { width: 18px; height: 18px; color: var(--accent); }
  .smartcard .bar { margin-top: 8px; }

  /* Under the square: ▶, what is applied, reset. */
  .playfab { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 46px; height: 46px; border-radius: 50%; border: none; background: var(--accent); color: var(--accent-fg); font-size: 16px; padding: 0;
          box-shadow: 0 2px 8px rgba(0,0,0,.14); }
  .playfab .ic { width: 20px; height: 20px; }
  .fxbar { display: flex; align-items: center; gap: 12px; min-height: 48px; max-width: 340px; margin: 0 auto; font-size: 13px; }
  .fxbar .link { padding: 4px 0; }
  .fxbar .val { font-variant-numeric: tabular-nums; }

  /* Effect tabs */
  .tabs { display: flex; gap: 8px; overflow-x: auto; margin: 14px -16px 0; padding: 2px 16px 4px; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs.fl { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 36px); }
  .tabs.fr { -webkit-mask-image: linear-gradient(to left, transparent 0, #000 36px); }
  .tabs.fl.fr { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 36px, #000 calc(100% - 36px), transparent 100%); }
  .tab { flex: none; position: relative; min-height: 38px; padding: 8px 16px; border-radius: 19px; border: none; background: var(--fill); color: var(--fg); font-size: 15px; font-weight: 500; }
  .tab.on { background: var(--fg); color: var(--card); font-weight: 650; }
  .tab.has::after { content: ""; position: absolute; top: 4px; right: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--card); }

  /* Choices: filter tiles and chips */
  .tiles { display: flex; gap: 12px; overflow-x: auto; margin: 0 -16px; padding: 6px 16px 6px; scrollbar-width: none; }
  .tiles::-webkit-scrollbar { display: none; }
  .tile { flex: none; width: 76px; border: none; background: none; padding: 0; color: var(--fg); font-size: 13px; text-align: center; }
  .tile canvas { display: block; width: 76px; height: 76px; border-radius: 16px; margin: 0 0 6px; box-shadow: inset 0 0 0 1px var(--line);
          background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 12px 12px; transition: box-shadow .2s; }
  .tile.on canvas { box-shadow: 0 0 0 2px var(--card), 0 0 0 4.5px var(--accent); }
  .tile.on { color: var(--accent); font-weight: 650; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chipb { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 8px 15px; border-radius: 20px; border: none; background: var(--fill); color: var(--fg); font-size: 15px; font-weight: 500; }
  .chipb.on { background: var(--accent); color: var(--accent-fg); font-weight: 600; }
  .chipb .ic { width: 18px; height: 18px; }
  .chipb > span.ic { display: inline-block; width: auto; min-width: 1.1em; text-align: center; }
  input[type=range].range { -webkit-appearance: none; appearance: none; width: 100%; height: 32px; margin: 4px 0 2px; padding: 0; border: none; background: transparent; }
  input[type=range].range::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--accent) var(--p, 0%), var(--fill2) var(--p, 0%)); }
  input[type=range].range::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; margin-top: -12px; border-radius: 50%; background: #fff; border: none;
          box-shadow: 0 3px 8px rgba(0,0,0,.18), 0 0 0 .5px rgba(0,0,0,.06); }

  /* Sound search */
  .results { margin-top: 10px; max-height: 340px; overflow-y: auto; border-radius: 14px; background: var(--fill); }
  .res { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 8px 12px; }
  .res + .res { box-shadow: 0 -.5px 0 var(--line); }
  .res.sel { background: var(--sel); }
  .res .dot { width: 12px; height: 12px; border-radius: 50%; flex: none; }
  .res .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .res .play { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; border: none; background: var(--card); color: var(--accent); font-size: 15px; flex: none; }
  .res .play .ic { width: 18px; height: 18px; }
  .res .use { min-height: 36px; padding: 6px 16px; border-radius: 18px; border: none; background: var(--accent); color: var(--accent-fg); font-weight: 600; flex: none; }

  .res.yt { flex-wrap: wrap; }
  .ytopen { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; padding: 0; border: none; background: none; color: var(--fg); font: inherit; text-align: left; }
  .thumb { position: relative; flex: none; width: 92px; height: 52px; border-radius: 8px; overflow: hidden; background: var(--fill2); }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumb .badge { position: absolute; right: 4px; bottom: 4px; padding: 1px 5px; border-radius: 4px; background: rgba(0,0,0,.75); color: #fff; font-size: 11px; font-weight: 600; }
  .ytopen .tx { min-width: 0; flex: 1; font-size: 15px; line-height: 1.25; }
  .ytopen .t { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .ytopen small { display: block; margin-top: 2px; color: var(--muted); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .results.ytlist { max-height: 460px; }
  .res.yt.sel > .use { display: none; }
  .ytp { flex-basis: 100%; padding: 2px 0 4px; }
  .ytp .range { flex: 1; min-width: 0; }
  .ytp .yttime { flex: none; font-size: 13px; font-variant-numeric: tabular-nums; color: var(--muted); }
  .ytp .big { margin: 8px 0; }
  .ytp .muted:not(.err), .ytp .yttime, .res.yt.sel small { color: var(--fg); }

  /* Bottom bar: the next step stays in reach. */
  .dock { flex: none; display: flex; align-items: center; gap: 12px; padding: 8px 16px; background: var(--card); box-shadow: 0 -.5px 0 var(--line); animation: rise .25s cubic-bezier(.2,.8,.3,1); }
  .sheet.dark .dock { background: #1c1c1e; }
  .dock .big { width: auto; flex: none; min-height: 44px; padding: 9px 22px; font-size: 16px; border-radius: 22px; }
  .dock .txt { flex: 1; min-width: 0; font-size: 13px; color: var(--muted); }
  .dock .txt b { display: block; color: var(--fg); font-size: 15px; font-weight: 650; }
  .dock .bar { margin-top: 6px; }
  @keyframes rise { from { transform: translateY(100%); } to { transform: none; } }

  /* Tools: every effect visible at once, as a grid of icons with names (no sideways scrolling). */
  .tabs { display: grid; grid-template-columns: repeat(auto-fill, minmax(50px, 1fr)); gap: 4px 2px; overflow: visible; margin: 12px 0 0; padding: 0; -webkit-mask-image: none !important; }
  .tab { display: flex; flex-direction: column; align-items: center; gap: 5px; min-height: 0; padding: 4px 0 2px; border-radius: 14px; background: none; color: var(--muted); font-size: 12.5px; font-weight: 500; }
  .tab .ic { box-sizing: content-box; width: 22px; height: 22px; padding: 10px; border-radius: 16px; background: var(--fill); color: var(--fg); transition: background-color .2s, color .2s; }
  .tab.on { background: none; color: var(--accent); font-weight: 650; }
  .tab.on .ic { background: var(--accent); color: var(--accent-fg); }
  .tab.has::after { top: 3px; right: calc(50% - 25px); width: 9px; height: 9px; }
  .tab.on.has::after { background: var(--fg); }

  /* First screen */
  .hero { text-align: center; padding: 18px 4px 6px; }
  .hero .art { display: inline-flex; align-items: center; justify-content: center; width: 76px; height: 76px; border-radius: 22px; background: var(--tint); color: var(--accent); margin-bottom: 14px; }
  .hero .art .ic { width: 40px; height: 40px; stroke-width: 1.7; }
  .hero h2 { justify-content: center; font-size: 24px; margin: 0 0 6px; }
  .hero p { margin: 0 auto 20px; max-width: 300px; color: var(--muted); font-size: 15px; line-height: 1.4; }
  .picsec:not(.has) > h2 { display: none; }
  .picsec:not(.has) .remix { width: 100%; justify-content: center; min-height: 52px; margin-top: 10px !important; border-radius: 16px; background: var(--tint); color: var(--ink); font-size: 17px; font-weight: 600; }
  .picsec:not(.has) .pictip { text-align: center; margin-top: 12px !important; }
  /* With a picture: its name and a small «Change» button on one line. */
  .pichead { display: flex; flex-direction: column; }
  .picsec.has .pichead { flex-direction: row-reverse; align-items: center; gap: 12px; margin-bottom: 8px; }
  .picsec.has .pichead .picinfo { flex: 1; min-width: 0; margin: 0 !important; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .picsec.has .pichead .big { width: auto; flex: none; min-height: 36px; padding: 6px 14px; border-radius: 18px; background: var(--fill); color: var(--ink); font-size: 15px; font-weight: 600; }
  .recent { margin: 22px -16px 0; padding: 14px 16px 2px; box-shadow: 0 -.5px 0 var(--line); text-align: left; }
  .recent .rh { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .recent .rh b { font-size: 15px; font-weight: 650; }
  .recent .rh .link { padding: 0; min-height: 32px; }
  .rstrip { display: flex; gap: 8px; overflow-x: auto; margin: 0 -16px; padding: 2px 16px 4px; scrollbar-width: none; }
  .rstrip::-webkit-scrollbar { display: none; }
  .rtile { flex: none; width: 76px; height: 76px; padding: 6px; border: none; border-radius: 14px; overflow: hidden;
           background: repeating-conic-gradient(var(--chk1) 0 25%, var(--chk2) 0 50%) 50% / 14px 14px; }
  .rtile img { display: block; width: 100%; height: 100%; object-fit: contain; }

  /* The square stays in view while you change its effects. */
  .stage { position: sticky; top: 0; z-index: 3; margin: 0 -16px; padding: 0 16px 4px; background: var(--card); }
  .sheet.stuck .stage { box-shadow: 0 .5px 0 var(--line); }

  /* Create: the button steps back once the sticker is made (sending is next). */
  #create.done { background: var(--tint); color: var(--ink); }
  details.meta { margin: 0 0 12px; border-radius: 14px; background: var(--fill); }
  details.meta > summary { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 8px 14px; list-style: none; color: var(--fg); font-size: 16px; font-weight: 500; cursor: pointer; }
  details.meta > summary::-webkit-details-marker { display: none; }
  details.meta > summary .grow { min-width: 0; }
  details.meta > summary small { display: block; color: var(--muted); font-size: 13px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  details.meta > summary > .ic:first-child { color: var(--accent); }
  details.meta > summary .chev { color: var(--muted); width: 18px; height: 18px; transition: transform .2s; }
  details.meta[open] > summary .chev { transform: rotate(180deg); }
  details.meta > .in { padding: 0 14px 14px; }
  details.meta input[type=text] { background: var(--card); }

  /* Send: a list of destinations, like a share sheet. */
  .slist { border-radius: 16px; background: var(--fill); overflow: hidden; }
  .srow { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 60px; padding: 10px 14px; border: none; border-radius: 0; background: none; color: var(--fg); font-size: 16px; font-weight: 500; text-align: left; }
  .srow + .srow { box-shadow: 0 -.5px 0 var(--line); }
  .srow:active:not(:disabled) { transform: none; background: var(--fill); }
  .srow .si { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 38px; height: 38px; border-radius: 50%; background: var(--card); color: var(--accent); }
  .srow .si .ic { width: 20px; height: 20px; }
  .srow.main .si { background: var(--accent); color: var(--accent-fg); }
  .srow .tl { flex: 1; min-width: 0; }
  .srow .tl small { display: block; color: var(--muted); font-size: 13px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .srow .chev { color: var(--muted); width: 18px; height: 18px; }
  .srow:disabled { opacity: .4; }
  .tip { display: flex; gap: 10px; align-items: flex-start; margin-top: 14px; }
  .pane .tip, .searchbox .tip { margin-top: 10px; }
  .tip .ic { flex: none; width: 18px; height: 18px; color: var(--muted); margin-top: 1px; }

  /* Message with an Undo button. */
  .toast.act { pointer-events: auto; display: flex; align-items: center; gap: 14px; text-align: left; padding: 8px 8px 8px 18px; }
  .toast .tu { border: none; background: none; color: #6ee7a8; font-weight: 700; font-size: 15px; padding: 8px 10px; border-radius: 10px; min-height: 36px; }
  .toast .tu:active { background: rgba(255,255,255,.12); }
  footer.foot { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 0; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
  `;

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null) continue;
        if (k === "class") el.className = v;
        else if (k === "style") el.style.cssText = v;
        else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
        else if (k in el) el[k] = v;
        else el.setAttribute(k, v);
      }
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }

  const num = (x) => (WAAS.i18n ? WAAS.i18n.num(x) : String(x)); // 1.5 → «1,5» in Spanish
  const fmtT = (t) => (t >= 60 ? Math.floor(t / 60) + ":" + num((t % 60).toFixed(1).padStart(4, "0")) : num(t.toFixed(2)) + " s");
  const fmtB = (b) => (b >= 1e6 ? num((b / 1e6).toFixed(2)) + " MB" : Math.round(b / 1000) + " KB");
  const store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage */ } },
  };
  const isDark = () => {
    if (WAAS.theme) return WAAS.theme.dark;
    try {
      return document.body.classList.contains("dark") || document.documentElement.classList.contains("dark") ||
        matchMedia("(prefers-color-scheme: dark)").matches;
    } catch (e) { return false; }
  };
  // Icons (SVG built node by node: the page forbids innerHTML).
  const SVGNS = "http://www.w3.org/2000/svg";
  const icon = (...paths) => {
    const svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "ic");
    svg.setAttribute("aria-hidden", "true");
    for (const d of paths) {
      const p = document.createElementNS(SVGNS, "path");
      if (typeof d === "string") p.setAttribute("d", d);
      else { p.setAttribute("d", d.d); if (d.fill) p.setAttribute("style", "fill:currentColor;stroke:none"); }
      svg.append(p);
    }
    return svg;
  };
  const ICONS = {
    light: () => icon("M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z", "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"),
    dark: () => icon("M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"),
    auto: () => icon("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z", { d: "M12 3v18a9 9 0 0 0 0-18z", fill: true }),
    undo: () => icon("M9 14L4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"),
    redo: () => icon("M15 14l5-5-5-5", "M20 9H9.5a5.5 5.5 0 0 0 0 11H13"),
    library: () => icon("M5 4h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M14 4h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z",
      "M5 13h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z", "M16.5 13v7M13 16.5h7"),
    more: () => icon({ d: "M12 3.5a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6zM12 10.2a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6zM12 16.9a1.8 1.8 0 1 0 0 3.6a1.8 1.8 0 1 0 0-3.6z", fill: true }),
    back: () => icon("M15 5l-7 7 7 7"),
    update: () => icon("M12 4v11", "M7 10l5 5 5-5", "M5 20h14"),
    log: () => icon("M7 3h7l5 5v13H7z", "M14 3v5h5", "M10 13h6M10 17h6"),
    // One drawn set for every button (no emoji: they look different on every phone).
    play: () => icon({ d: "M8 5.6v12.8a1 1 0 0 0 1.5.86l10.4-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6z", fill: true }),
    pause: () => icon({ d: "M7 5h3.2v14H7zM13.8 5H17v14h-3.2z", fill: true }),
    stop: () => icon({ d: "M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z", fill: true }),
    close: () => icon("M7 7l10 10M17 7L7 17"),
    check: () => icon("M5 12.5l4.5 4.5L19 7.5"),
    plus: () => icon("M12 5v14M5 12h14"),
    minus: () => icon("M5 12h14"),
    left: () => icon("M15 5l-7 7 7 7"),
    right: () => icon("M9 5l7 7-7 7"),
    down: () => icon("M6 9l6 6 6-6"),
    scissors: () => icon("M6 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z", "M6 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z", "M8.2 7.3L20 18.5", "M8.2 16.7L20 5.5"),
    sparkles: () => icon("M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z", "M18.5 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"),
    brush: () => icon("M19 3.5a1.9 1.9 0 0 1 2.7 2.7L12.5 15.4l-2.9-2.9z", "M9.3 13.3c-2.6 0-4.1 1.7-4.1 3.6S4.3 20 3 20.6c1.1.5 2.7.6 4.2.6 2.9 0 5-1.9 5-4.6"),
    eraser: () => icon("M8 20h12", "M4.6 15.4l9.2-9.2a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11.6 18H7.2z", "M9 11l5 5"),
    reset: () => icon("M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9", "M4.5 4.5V9H9"),
    remix: () => icon("M4.5 11a7.5 7.5 0 0 1 13.2-4.2L19.5 9", "M19.5 4.5V9H15", "M19.5 13a7.5 7.5 0 0 1-13.2 4.2L4.5 15", "M4.5 19.5V15H9"),
    zoomOut: () => icon("M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z", "M20 20l-4.8-4.8", "M7.5 10.5h6"),
    hand: () => icon("M8 12.5V5.8a1.4 1.4 0 0 1 2.8 0V11", "M10.8 11V4.4a1.4 1.4 0 0 1 2.8 0V11", "M13.6 11V5.8a1.4 1.4 0 0 1 2.8 0v4.7",
      "M16.4 10.5V8.6a1.4 1.4 0 0 1 2.8 0v5.9A6.5 6.5 0 0 1 12.7 21h-.9a6 6 0 0 1-4.7-2.3l-3-3.8a1.5 1.5 0 0 1 2.3-1.9L8 14.6"),
    mirror: () => icon("M12 3v18", "M9 7.5L4 12l5 4.5z", "M15 7.5l5 4.5-5 4.5z"),
    flip: () => icon("M3 12h18", "M7.5 9L12 4l4.5 5z", "M7.5 15l4.5 5 4.5-5z"),
    shadow: () => icon({ d: "M14 8.5a6 6 0 1 1 0 12a6 6 0 1 1 0-12z", fill: true }, "M10 3.5a6 6 0 1 0 0 12a6 6 0 1 0 0-12z"),
    music: () => icon("M9 18V5.5l11-2v12.5", "M6 15a3 3 0 1 0 0 6a3 3 0 1 0 0-6z", "M17 13a3 3 0 1 0 0 6a3 3 0 1 0 0-6z"),
    rise: () => icon("M3 17l6-6 4 4 8-8", "M15 7h6v6"),
    swap: () => icon("M7 4L3 8l4 4", "M3 8h14", "M17 20l4-4-4-4", "M21 16H7"),
    squash: () => icon("M12 3v6", "M9 6l3 3 3-3", "M12 21v-6", "M9 18l3-3 3 3", "M4 12h16"),
    speaker: () => icon("M4 9.5h3.5L12.5 5v14l-5-4.5H4z", "M16 9a4.5 4.5 0 0 1 0 6", "M18.8 6.5a8 8 0 0 1 0 11"),
    louder: () => icon("M3 9.5h3.5L11.5 5v14l-5-4.5H3z", "M18 8.5v7M14.5 12h7"),
    fadeIn: () => icon("M4 19h16", "M4 19L20 6v13"),
    fadeOut: () => icon("M4 19h16", "M4 6l16 13H4z"),
    fadeBW: () => icon("M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z", { d: "M12 3.5v17a8.5 8.5 0 0 0 0-17z", fill: true }),
    length: () => icon("M3.5 12h17", "M7 8.5L3.5 12 7 15.5", "M17 8.5l3.5 3.5-3.5 3.5"),
    photo: () => icon("M5 4.5h14A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5z", "M3.5 16l4.5-4.5 4 4 3-3 5.5 5.5", "M15.5 8a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z"),
    send: () => icon("M20.5 3.5L3.5 10.6l6.8 3.1 3.1 6.8z", "M10.3 13.7l10.2-10.2"),
    forward: () => icon("M14 5l7 7-7 7", "M21 12H10a6.5 6.5 0 0 0-6.5 6.5V20"),
    save: () => icon("M12 3.5v11", "M7.5 10l4.5 4.5 4.5-4.5", "M4.5 16v2.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V16"),
    person: () => icon("M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8z", "M4.5 20.5a7.5 7.5 0 0 1 15 0"),
    edit: () => icon("M4 20h4.2L19.4 8.8a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8z", "M13.8 6l4.2 4.2"),
    trash: () => icon("M4 7h16", "M9.5 7V4.5h5V7", "M6 7l1 13h10l1-13", "M10 11v5.5M14 11v5.5"),
    info: () => icon("M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z", "M12 11v5.5", { d: "M12 7a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2z", fill: true }),
    // Tools (effects and sound effects)
    sticker: () => icon("M5.5 3.5h13a2 2 0 0 1 2 2V14l-6.5 6.5H5.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z", "M20.5 14H16a2 2 0 0 0-2 2v4.5", "M8 9.5v4", "M11 7.5v8", "M14 9.5v3"),
    slides: () => icon("M7.5 7.5h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-12a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z", "M3.5 15.5v-10a2 2 0 0 1 2-2h11"),
    trim: () => icon("M7 4H4.5v16H7", "M17 4h2.5v16H17", "M9.5 12h5", "M12 9.5v5"),
    crop: () => icon("M6.5 2.5v13a2 2 0 0 0 2 2h13", "M2.5 6.5h13a2 2 0 0 1 2 2v13"),
    parts: () => icon({ d: "M9 12.5a3 4.5 0 1 0 6 0a3 4.5 0 1 0-6 0z", fill: true }, "M12 2.5v3", "M12 19.5v2", "M3.5 12.5h2.5", "M18 12.5h2.5", "M6 6l1.8 1.8", "M18 6l-1.8 1.8"),
    filters: () => icon("M12 3.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10z", "M8 10.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10z", "M16 10.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10z"),
    animate: () => icon("M14.5 7.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10z", "M2.5 9.5h5", "M3.5 13h4", "M2.5 16.5h5.5"),
    text: () => icon("M5 7V5h14v2", "M12 5v14", "M9 19h6"),
    gauge: () => icon("M4 18a8.5 8.5 0 1 1 16 0", "M12 15l4.5-5", { d: "M12 13.5a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2z", fill: true }),
    repeat: () => icon("M17 3l3 3-3 3", "M4 11.5V9a3 3 0 0 1 3-3h13", "M7 21l-3-3 3-3", "M20 12.5V15a3 3 0 0 1-3 3H4"),
    waves: () => icon("M3 12h1.5", "M7 8v8", "M11 4.5v15", "M15 8.5v7", "M19 10.5v3", "M21.5 12H21"),
    layers: () => icon("M12 3.5l8.5 4.5-8.5 4.5-8.5-4.5z", "M3.5 12l8.5 4.5 8.5-4.5", "M3.5 16l8.5 4.5 8.5-4.5"),
    gear: () => icon("M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"),
    tag: () => icon("M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.6 6.6a1.5 1.5 0 0 1-2.1 0z", { d: "M8 6.8a1.2 1.2 0 1 0 0 2.4a1.2 1.2 0 1 0 0-2.4z", fill: true }),
    // Motions (picture effects and moving parts)
    none: () => icon("M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z", "M6 18l12-12"),
    shake: () => icon("M3 12l2.5-6 3 12 3-12 3 12 3-12L20 12h1"),
    pulse: () => icon("M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z", "M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z"),
    spin: () => icon("M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9", "M19.5 4.5V9H15"),
    wobble: () => icon("M2.5 12c2.4-6 4.8-6 7.2 0s4.8 6 7.2 0c1.1-2.6 2.6-3.6 4.6-3.6"),
    bounce: () => icon("M12 3v9", "M8.5 6.5L12 3l3.5 3.5", "M5 18.5c0-1.6 3.1-2.8 7-2.8s7 1.2 7 2.8-3.1 2.8-7 2.8-7-1.2-7-2.8z"),
    zoom: () => icon("M14.5 3.5h6v6", "M9.5 20.5h-6v-6", "M20.5 3.5L14 10", "M3.5 20.5L10 14"),
    swing: () => icon("M5 19a9 9 0 0 1 9-14", "M10.5 3.5L14 5l-1.5 3.5", { d: "M5 17.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z", fill: true }),
    stretch: () => icon("M12 3.5v17", "M8.5 7L12 3.5 15.5 7", "M8.5 17l3.5 3.5 3.5-3.5"),
    wave: () => icon("M2.5 9c2.4-3 4.8-3 7.2 0s4.8 3 7.2 0c1.1-1.4 2.6-2 4.6-2", "M2.5 15c2.4-3 4.8-3 7.2 0s4.8 3 7.2 0c1.1-1.4 2.6-2 4.6-2"),
  };
  // Motion id → its icon (picture effects and moving parts share the names).
  const MOTION_ICON = { none: "none", shake: "shake", pulse: "pulse", spin: "spin", wobble: "wobble", bounce: "bounce", zoom: "zoom",
    jiggle: "wobble", swing: "swing", stretch: "stretch", wave: "wave", acted: "hand" };
  const ic = (name) => (name && ICONS[name] ? ICONS[name]() : null);
  // A button's icon and text together (setting textContent would drop the icon).
  // An explanation, quiet, with an ⓘ in front.
  const tip = (txt) => h("div", { class: "muted tip" }, ic("info"), h("span", null, txt));
  const lab = (b, name, txt) => { b.replaceChildren(...[ic(name), txt].filter((x) => x != null && x !== "")); return b; };
  const THEME_NAMES = { auto: T("Auto (follow the phone)"), light: T("Light"), dark: T("Dark") };
  const isVideoFile = (f) => /^video\//i.test(f.type || "") || /\.(mp4|m4v|mov|webm|mkv|3gp|avi)$/i.test(f.name || "");
  const isAudioFile = (f) => /^audio\//i.test(f.type || "") || /\.(mp3|m4a|aac|ogg|opus|wav|flac|amr|weba)$/i.test(f.name || "");
  // A short vibration from the app (follows the phone's touch-feedback setting): tick, success, error.
  const buzz = (kind) => { try { const A = bridge(); if (A && typeof A.haptic === "function") A.haptic(kind); } catch (e) { /* no app */ } };
  const baseName = (f) => (f && f.name ? f.name.replace(/\.[^.]+$/, "") : "sticker") || "sticker";

  function toB64(blob) {
    return blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }

  // Files picked on Android are links to the gallery's copy, read again on every use. If the gallery
  // (e.g. Google Photos) revokes access or reports a change, later reads fail ("could not be decoded",
  // "MEDIA_ELEMENT_ERROR"). Copy the bytes once, right after picking, so the sticker never depends on it.
  const MAX_COPY = 300e6;
  async function ownCopy(file) {
    if (!file || file.size > MAX_COPY) return file;
    try {
      const buf = await file.arrayBuffer();
      return new File([buf], file.name, { type: file.type, lastModified: file.lastModified });
    } catch (e) {
      throw new Error(T("Could not read the file from your gallery (") + (e && e.message ? e.message : e) + ")");
    }
  }
  // Explains the errors browsers give when a file can no longer be read.
  function friendly(e) {
    const m = String((e && e.message) || e);
    if (/could not be decoded|MEDIA_ELEMENT_ERROR|NotReadable|could not be read/i.test(m)) return m + T(" — choose the file again.");
    return m;
  }

  function download(blob, name) {
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function mount() {
    if (document.getElementById("waas-root")) return;
    const host = h("div", { id: "waas-root", style: "position:fixed;left:0;top:0;z-index:2147483000;display:none" });
    document.body.append(host);
    if (WAAS.focus) WAAS.focus.guard(host); // typing in the panel stays in the panel (focus.js)
    const root = host.attachShadow({ mode: "open" });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
    } catch (e) {
      root.append(h("style", { textContent: CSS }));
    }

    // The page is laid out wider than the phone and scaled down: scale the panel back up so it
    // fills the screen at normal size.
    const fit = () => {
      const scale = P.android && screen.width ? Math.max(1, window.innerWidth / screen.width) : 1;
      host.style.zoom = String(scale);
      host.style.width = window.innerWidth / scale + "px";
      host.style.height = window.innerHeight / scale + "px";
    };
    window.addEventListener("resize", fit);
    fit();

    // ---------------------------------------------------------------- shared state
    const G = { busy: false, abort: null };
    const S = {
      visual: null,        // { kind: "video"|"gif"|"image", file, info }
      videoAudio: null,    // probeAudio() of the video, or null if it has no sound
      audioMode: null,     // "own" | "file" | "mic" | "search" | "none" (no sound)
      silentLen: 0,        // without sound: how long an animated photo or slideshow lasts (0 = automatic)
      audioFile: null,     // File for "file" and "mic"
      fit: "auto",
      result: null,
      resultKey: null,
      lib: { last: null, lastSent: false, lastVisual: null }, // the My stickers entry this project last made
      slideOpts: { trans: "fade", timing: "even" },              // slideshow: transition and when photos change
      layers: [],          // extra sounds: { id, file, name, at, start, len, vol } on top of the background
      bgVol: 1,            // background volume when there are extra sounds
      urls: [],
    };
    const refreshers = new Set();
    const refresh = () => refreshers.forEach((fn) => { try { fn(); } catch (e) { log("warn", "ui:refresh", e); } });
    const run = async (name, fn) => {
      const ac = new AbortController();
      G.abort = ac;
      G.busy = true;
      refresh();
      try { return await WAAS.run(name, () => fn(ac.signal)); } finally { G.abort = null; G.busy = false; refresh(); }
    };

    // ---------------------------------------------------------------- trimmer (video or audio)
    function makeTrimmer(kind, opts = {}) {
      const isVideo = kind === "video";
      const media = isVideo ? h("video", { playsInline: true, preload: "auto" }) : h("audio", { preload: "auto" });
      // Strip: the waveform (audio) or a row of frames (video). Outside the clip is dimmed; each cut is a thin
      // line you move by its knob under the strip, so your finger never covers where the cut is.
      const strip = h("canvas");
      const dimL = h("div", { class: "dim l" }), dimR = h("div", { class: "dim r" });
      const selBar = h("div", { class: "selr" });
      const mkCut = (label) => {
        const bubble = h("span", { class: "bubble" });
        const c = h("div", { class: "cut" }, bubble, h("div", { class: "knob", title: label, "aria-label": label }, h("i"), h("i")));
        c.bubble = bubble;
        return c;
      };
      const hS = mkCut(T("Start of the clip")), hE = mkCut(T("End of the clip"));
      const ph = h("div", { class: "ph" });
      const track = h("div", { class: "track" + (isVideo ? "" : " audio") }, strip, dimL, dimR, selBar, ph, hS, hE);
      const playBtn = lab(h("button", { class: "btn" }), "play", T("Play clip"));
      const tv = (label, cls) => { const v = h("span"); return { v, el: h("div", { class: "tv" + (cls ? " " + cls : "") }, v, h("small", null, label)) }; };
      const startVal = tv(T("start")), endVal = tv(T("end")), lenVal = tv(T("clip"), "mid");
      const t = { start: 0, end: 0, playhead: 0, stopAt: null, dur: 0, offset: 0, url: null, peaks: null, peakMax: 1 };
      const listeners = new Set();
      const emit = () => listeners.forEach((fn) => fn());
      // − / + move a cut by 0.05 s; hold to keep moving.
      const holdBtn = (txt, label, fn) => {
        const b = h("button", { textContent: txt, title: label, "aria-label": label });
        let timer = 0, rep = 0;
        const end = () => { clearTimeout(timer); clearInterval(rep); timer = rep = 0; };
        b.addEventListener("pointerdown", (ev) => {
          if (b.disabled || G.busy) return;
          ev.preventDefault();
          fn();
          timer = setTimeout(() => { rep = setInterval(fn, 70); }, 420);
        });
        for (const e of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(e, end);
        b.addEventListener("click", (ev) => { if (ev.detail === 0) fn(); }); // keyboard
        return b;
      };
      const el = h("div", { class: "trim" },
        isVideo ? media : null, track,
        h("div", { class: "trow" },
          h("div", { class: "stp" }, holdBtn("−", T("Start earlier"), () => setStart(t.start - STEP)), startVal.el, holdBtn("+", T("Start later"), () => setStart(t.start + STEP))),
          lenVal.el,
          h("div", { class: "stp" }, holdBtn("−", T("End earlier"), () => setEnd(t.end - STEP)), endVal.el, holdBtn("+", T("End later"), () => setEnd(t.end + STEP)))),
        h("div", { class: "row" }, playBtn, h("span", { class: "muted grow", style: "text-align:right" }, T("Drag the knobs under the strip"))));

      const layout = () => {
        const d = t.dur || 1;
        const f = (x) => Math.max(0, Math.min(1, x / d));
        const pct = (x) => f(x) * 100 + "%";
        dimL.style.width = pct(t.start);
        dimR.style.width = (1 - f(t.end)) * 100 + "%";
        selBar.style.left = pct(t.start);
        selBar.style.width = Math.max(0, f(t.end) - f(t.start)) * 100 + "%";
        hS.style.left = pct(t.start);
        hE.style.left = pct(t.end);
        // Time labels over the cuts stay inside the strip at both ends.
        hS.bubble.style.transform = `translateX(${-f(t.start) * 100}%)`;
        hE.bubble.style.transform = `translateX(${-f(t.end) * 100}%)`;
        hS.bubble.textContent = fmtT(t.start);
        hE.bubble.textContent = fmtT(t.end);
        ph.style.left = pct(t.playhead);
        startVal.v.textContent = fmtT(t.start);
        endVal.v.textContent = fmtT(t.end);
        lenVal.v.textContent = fmtT(t.end - t.start);
      };

      // Frames of the video along the strip, taken from a second, hidden video element.
      let thumbs = null, thumbTok = 0, thumbsDone = false;
      async function makeThumbs(url) {
        const tok = ++thumbTok;
        thumbs = null; thumbsDone = false;
        const w = track.clientWidth || 320, hh = track.clientHeight || 52, dpr = Math.min(2, window.devicePixelRatio || 1);
        const v = h("video", { muted: true, playsInline: true, preload: "auto" });
        v.src = url;
        try {
          await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("thumbs")); setTimeout(() => rej(new Error("thumbs timeout")), 10000); });
          const ar = v.videoWidth / v.videoHeight || 1;
          const n = Math.max(3, Math.min(14, Math.ceil(w / (hh * ar))));
          const c = new OffscreenCanvas(Math.round(w * dpr), Math.round(hh * dpr)), x = c.getContext("2d");
          const sw = c.width / n, sh = c.height;
          thumbs = c;
          for (let i = 0; i < n; i++) {
            if (tok !== thumbTok) return;
            await new Promise((res) => { const done = () => { v.removeEventListener("seeked", done); res(); }; v.addEventListener("seeked", done); setTimeout(done, 2500); v.currentTime = t.offset + ((i + 0.5) / n) * t.dur; });
            if (tok !== thumbTok) return;
            // Centre-crop each frame to its slot.
            const k = Math.max(sw / v.videoWidth, sh / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k;
            x.save(); x.beginPath(); x.rect(Math.round(i * sw), 0, Math.ceil(sw), sh); x.clip();
            x.drawImage(v, i * sw + (sw - dw) / 2, (sh - dh) / 2, dw, dh);
            x.restore();
            drawWave();
          }
          thumbsDone = true;
        } catch (e) {
          log("warn", "ui:thumbs", e);
        } finally {
          v.removeAttribute("src");
          try { v.load(); } catch (e) { /* ignore */ }
        }
      }

      const drawWave = () => {
        const w = track.clientWidth, hh = track.clientHeight;
        if (!w) return;
        const dpr = window.devicePixelRatio || 1;
        const W = Math.round(w * dpr), H = Math.round(hh * dpr);
        if (strip.width !== W || strip.height !== H) { strip.width = W; strip.height = H; }
        const ctx = strip.getContext("2d");
        ctx.clearRect(0, 0, W, H);
        if (isVideo) { if (thumbs) ctx.drawImage(thumbs, 0, 0, W, H); return; }
        if (!t.peaks) return;
        // Bars 2 px wide with 1 px gaps, centred on the middle line.
        ctx.fillStyle = getComputedStyle(track).getPropertyValue("--wave").trim() || "#54656f";
        const n = t.peaks.length, bw = Math.max(1, Math.round(2 * dpr)), step = bw + Math.max(1, Math.round(dpr)), mid = H / 2, norm = 1 / (t.peakMax || 1);
        for (let x = 0; x < W; x += step) {
          const a = Math.floor((x / W) * n), b = Math.max(a + 1, Math.floor(((x + step) / W) * n));
          let p = 0;
          for (let i = a; i < b && i < n; i++) if (t.peaks[i] > p) p = t.peaks[i];
          const hgt = Math.max(dpr, p * norm * (H - 8 * dpr));
          ctx.fillRect(x, mid - hgt / 2, bw, hgt);
        }
      };
      if (typeof ResizeObserver !== "undefined") new ResizeObserver(drawWave).observe(track);

      // One seek at a time (fast drags would otherwise queue dozens); the play position shows at once.
      // If a «seeked» never comes, a watchdog lets the next seek through.
      let seeking = false, pendingSeek = null, seekDog = 0;
      const seekTo = (x) => { pendingSeek = x; t.playhead = x; layout(); if (!seeking) doSeek(); };
      const doSeek = () => {
        if (pendingSeek == null) return;
        const x = pendingSeek; pendingSeek = null; seeking = true;
        clearTimeout(seekDog);
        seekDog = setTimeout(seekDone, 400);
        media.currentTime = t.offset + x;
      };
      const seekDone = () => { clearTimeout(seekDog); seeking = false; if (pendingSeek != null) doSeek(); };
      media.addEventListener("seeked", seekDone);

      const changed = () => { layout(); emit(); };
      const setStart = (x, seek = true) => {
        if (!t.dur) return;
        t.start = Math.max(0, Math.min(x, t.end - MIN_LEN));
        changed();
        if (seek) { stop(); seekTo(t.start); }
      };
      const setEnd = (x, seek = true) => {
        if (!t.dur) return;
        t.end = Math.min(t.dur, Math.max(x, t.start + MIN_LEN));
        changed();
        if (seek) { stop(); seekTo(Math.max(t.start, t.end - 1 / 30)); }
      };

      const tAt = (ev) => {
        const r = track.getBoundingClientRect();
        return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * t.dur;
      };
      // Touch: the knobs (or a touch close to a cut) move that cut, keeping the distance between the finger
      // and the cut, so grabbing it never makes it jump. Anywhere else moves the play position.
      let drag = null;
      track.addEventListener("pointerdown", (ev) => {
        if (!t.dur || G.busy) return;
        const r = track.getBoundingClientRect();
        const x = ev.clientX - r.left;
        const xs = (t.start / t.dur) * r.width, xe = (t.end / t.dur) * r.width;
        const cut = ev.target.closest ? ev.target.closest(".cut") : null;
        let which = cut === hS ? "s" : cut === hE ? "e" : null;
        if (!which) {
          const ds = Math.abs(x - xs), de = Math.abs(x - xe), grab = Math.max(18, r.width * 0.05);
          which = Math.min(ds, de) > grab ? "p" : ds < de || (ds === de && x < xs) ? "s" : "e";
        }
        drag = { which, off: which === "s" ? t.start - tAt(ev) : which === "e" ? t.end - tAt(ev) : 0 };
        if (which !== "p") (which === "s" ? hS : hE).classList.add("drag");
        track.setPointerCapture(ev.pointerId);
        stop();
        applyDrag(ev);
        ev.preventDefault();
      });
      track.addEventListener("pointermove", (ev) => { if (drag) applyDrag(ev); });
      const endDrag = () => { drag = null; hS.classList.remove("drag"); hE.classList.remove("drag"); };
      track.addEventListener("pointerup", endDrag);
      track.addEventListener("pointercancel", endDrag);
      const applyDrag = (ev) => {
        const x = tAt(ev) + drag.off;
        if (drag.which === "s") setStart(x);
        else if (drag.which === "e") setEnd(x);
        else seekTo(x);
      };

      let raf = 0;
      const tick = () => {
        t.playhead = Math.max(0, media.currentTime - t.offset);
        layout();
        if (t.stopAt != null && media.currentTime >= t.offset + t.stopAt) { stop(); return; }
        if (!media.paused) raf = requestAnimationFrame(tick);
        else lab(playBtn, "play", T("Play clip"));
      };
      function stop() {
        if (opts.onStop) opts.onStop();
        cancelAnimationFrame(raf);
        if (!media.paused) media.pause();
        t.stopAt = null;
        lab(playBtn, "play", T("Play clip"));
      }
      const play = (from, to) => {
        stop();
        if (opts.onPlay) opts.onPlay();
        t.stopAt = to;
        seeking = false; pendingSeek = null;
        media.currentTime = t.offset + from;
        // Preview at the chosen speed; the pitch follows, as it will in the sticker.
        const rate = opts.rate ? opts.rate() : 1;
        media.preservesPitch = rate === 1 || !!(opts.keepPitch && opts.keepPitch());
        media.playbackRate = rate;
        lab(playBtn, "stop", T("Stop"));
        return media.play().then(() => { raf = requestAnimationFrame(tick); }).catch((e) => { lab(playBtn, "play", T("Play clip")); log("warn", "ui:play", e); });
      };
      playBtn.addEventListener("click", () => { if (!media.paused) stop(); else play(t.start, t.end); });

      const load = (file, { duration, offset = 0, peaks = null, peakMax = 1, len = DEFAULT_LEN }) => {
        stop();
        if (t.url) URL.revokeObjectURL(t.url);
        t.url = URL.createObjectURL(file);
        Object.assign(t, { dur: duration, offset, start: 0, end: Math.min(duration, len), playhead: 0, peaks, peakMax });
        media.addEventListener("loadeddata", () => seekTo(0), { once: true });
        media.src = t.url;
        changed();
        requestAnimationFrame(drawWave);
        if (isVideo) requestAnimationFrame(() => makeThumbs(t.url));
      };
      const clear = () => {
        stop();
        if (t.url) URL.revokeObjectURL(t.url);
        t.url = null;
        media.removeAttribute("src");
        Object.assign(t, { dur: 0, start: 0, end: 0, playhead: 0, peaks: null });
        thumbTok++; thumbs = null;
        changed();
        drawWave();
      };
      // Sets the clip exactly (used by "Match picture length").
      const setRange = (s, e) => {
        if (!t.dur) return;
        t.start = Math.max(0, Math.min(s, t.dur - MIN_LEN));
        t.end = Math.min(t.dur, Math.max(e, t.start + MIN_LEN));
        changed();
        stop();
        seekTo(t.start);
      };
      layout();
      return {
        el, media, load, clear, stop, drawWave, setRange,
        toggle: () => { if (!media.paused) stop(); else if (t.dur) play(t.start, t.end); },
        get dur() { return t.dur; },
        get offset() { return t.offset; },
        get peaks() { return t.peaks; },
        get peakMax() { return t.peakMax; },
        onChange: (fn) => listeners.add(fn),
        setMuted: (m) => { media.muted = m; },
        get loaded() { return t.dur > 0; },
        get start() { return t.start; },
        get playhead() { return t.playhead; },
        get thumbsDone() { return thumbsDone; },
        get end() { return t.end; },
        get len() { return t.end - t.start; },
        get key() { return t.start.toFixed(3) + "-" + t.end.toFixed(3); },
      };
    }

    // ---------------------------------------------------------------- 1. picture, crop and effects
    const FX = WAAS.fx, AFX = WAAS.afx;
    S.fx = FX.normalize({});
    S.afx = AFX.normalize({});
    S.stab = "trim";
    S.tab = "crop";
    // Moving parts (photos), see parts.js. PT: what the Parts tab is doing on the square.
    const PARTS = WAAS.parts;
    S.parts = [];
    const PT = { sel: -1, mode: null /* place | shape | paint | erase | act */, ptrs: new Map(), drag: null, rec: null, recRaf: 0, planKey: "", plan: null,
      srcKey: "", src: null, rd: null, overKey: "", brushAt: null, lastBrush: null, fullWarned: false, shape: null, vz: null, vcKey: "" };
    const partsOn = () => !!(S.visual && (S.visual.kind === "image" || S.visual.kind === "slides"));
    const editingParts = () => partsOn() && S.tab === "parts";
    const selPart = () => (partsOn() && PT.sel >= 0 ? S.parts[PT.sel] || null : null);
    const picInput = h("input", { type: "file", accept: "image/*,video/*", multiple: true, style: "display:none" });
    const addInput = h("input", { type: "file", accept: "image/*", multiple: true, style: "display:none" });
    const picBtn = h("button", { class: "big", textContent: T("Choose photo, GIF or video") });
    const picInfo = h("div", { class: "muted picinfo", style: "margin-top:8px" });
    const picTip = h("div", { class: "muted pictip", style: "margin-top:8px" }, T("Tip: pick several photos at once to make a slideshow."));
    // First screen: what the app does, the one thing to do first, and your latest stickers.
    const hero = h("div", { class: "hero" }, h("div", { class: "art" }, ic("sticker")), h("h2", null, T("Make a sticker with sound")),
      h("p", null, T("Pick a photo, GIF or video. Then add a sound, or keep it silent.")));
    const recentStrip = h("div", { class: "rstrip" });
    const recentAll = h("button", { class: "link" }, T("See all"));
    const recentBox = h("div", { class: "recent", style: "display:none" }, h("div", { class: "rh" }, h("b", null, T("Your latest stickers")), recentAll), recentStrip);
    // Slideshow: the photos in order. Tap one to frame it; the square shows the one you are framing.
    const slideCanvas = h("canvas", { class: "slc", style: "display:none" });
    // The photo with its moving parts, while the preview plays.
    let warpCanvas = h("canvas", { class: "slc", style: "display:none" });
    const slideStrip = h("div", { class: "slstrip" });
    const slideLabel = h("span", { class: "muted grow" });
    const slideLeft = h("button", { class: "btn", title: T("Move earlier"), "aria-label": T("Move earlier") }, ic("left"));
    const slideRight = h("button", { class: "btn", title: T("Move later"), "aria-label": T("Move later") }, ic("right"));
    const slideDel = h("button", { class: "btn", title: T("Remove this photo"), "aria-label": T("Remove this photo") }, T("Remove"));
    const slideTools = h("div", { class: "row sltools" }, slideLabel, slideLeft, slideRight, slideDel);
    const slideBox = h("div", { style: "display:none" }, slideStrip, slideTools);
    const toSlidesLink = h("button", { class: "link", style: "display:none" }, ic("plus"), T("Add more photos for a slideshow"));
    const remixLink = h("button", { class: "link remix", style: "display:none;margin-top:6px" }, ic("remix"), T("Remix a sticker from this chat"));
    const picImg = h("img", { alt: T("picture"), draggable: false, style: "display:none" });
    // A GIF previews on a canvas from its decoded frames, so speed and direction show live.
    const gifCanvas = h("canvas", { class: "gifc", style: "display:none" });
    // A cut-out video previews on a canvas: each frame drawn through its mask.
    const matteCanvas = h("canvas", { class: "gifc", style: "display:none" });
    const vTrim = makeTrimmer("video", { rate: () => fxNow().speed, keepPitch: () => S.afx.keepPitch, onPlay: () => stopAll(), onStop: () => { if (PV.playing || PV.starting) stopPreview(); } });
    const cropGrid = h("div", { class: "grid" });
    const cropZoom = h("div", { class: "zoom" });
    const cropHint = h("div", { class: "hint" }, T("Pinch to zoom · drag to move · double-tap: fit / fill"));
    const capCanvas = h("canvas", { class: "cap" });
    const partCanvas = h("canvas", { class: "cap", style: "display:none" });
    const ceCanvas = h("canvas", { class: "cap ce", style: "display:none" });
    const partHint = h("div", { class: "hint phint", style: "display:none" });
    // Ends «Add a part», «Act it out» or the brush, right on the square (their buttons may be scrolled away).
    const partDone = h("button", { class: "pdone", style: "display:none" }, ic("check"), T("Done"));
    // Smart select, on the square: step between the shapes found (hand → arm → person) and take back a tap.
    const pUndoTap = h("button", { title: T("Take back the last tap"), "aria-label": T("Take back the last tap") }, ic("undo"));
    const pSmaller = h("button", { title: T("A smaller shape"), "aria-label": T("Smaller shape") }, ic("minus"), T("Smaller"));
    const pBigger = h("button", { title: T("A bigger shape"), "aria-label": T("Bigger shape") }, ic("plus"), T("Bigger"));
    const partSize = h("div", { class: "psize", style: "display:none" }, pUndoTap, pSmaller, pBigger);
    // Zoomed in while editing parts: how close, and the way back to the whole square.
    const pZoom = h("button", { class: "pzoom", style: "display:none", title: T("Zoom out"), "aria-label": T("Zoom out") });
    const playFab = h("button", { class: "playfab", title: T("Preview"), "aria-label": T("Preview") }, ic("play"));
    // The square is the sticker: what is inside it is what gets sent. Outside the picture stays transparent.
    // It also previews the effects live (CSS on the picture + the caption drawn on top).
    const cropBox = h("div", { class: "crop" }, picImg, gifCanvas, vTrim.media, matteCanvas, slideCanvas, warpCanvas, capCanvas, partCanvas, ceCanvas, cropGrid, cropZoom, cropHint, partHint, partSize, pZoom, partDone);
    const fitBtn = h("button", { textContent: T("Fit whole picture") });
    const fillBtn = h("button", { textContent: T("Fill the square") });
    const chipBtn = (icon, label, onclick) => h("button", { class: "chipb", onclick }, ICONS[icon] ? ic(icon) : icon ? h("span", { class: "ic" }, icon) : null, label);
    // On/off option: a row with a switch (refresh toggles «on»; aria-pressed follows it).
    const toggleBtn = (icon, label, onclick) => h("button", { class: "tgl", onclick, "aria-pressed": "false" }, ic(icon), h("span", { class: "tl" }, label), h("span", { class: "sw" }));

    // Crop tab: framing and flips.
    const mirrorBtn = toggleBtn("mirror", T("Mirror"), () => setFx({ mirror: !S.fx.mirror }));
    const flipBtn = toggleBtn("flip", T("Upside down"), () => setFx({ flipV: !S.fx.flipV }));
    // Filters tab: one tile per filter, showing the picture with that filter.
    const tiles = FX.FILTERS.map((f) => {
      const c = h("canvas", { width: 148, height: 148 });
      const b = h("button", { class: "tile", onclick: () => setFx({ filter: f.id }) }, c, f.label);
      return { f, b, c };
    });
    // Animate tab: one motion, any fades.
    const motionBtns = FX.MOTIONS.map((m) => ({ id: m.id, b: chipBtn(MOTION_ICON[m.id] || m.icon, m.label, () => setFx({ motion: m.id })) }));
    const fadeBtns = [["fadeIn", T("Fade in")], ["fadeOut", T("Fade out")], ["fadeBW", T("Fade to B&W")]]
      .map(([k, label]) => ({ k, b: toggleBtn(k, label, () => setFx({ [k]: !S.fx[k] })) }));
    const pulseNote = h("div", { class: "muted", style: "margin-top:8px" });
    // Text tab: classic meme captions.
    const topInput = h("input", { type: "text", maxLength: FX.MAX_TEXT, placeholder: T("Top text"), enterKeyHint: "next" });
    const botInput = h("input", { type: "text", maxLength: FX.MAX_TEXT, placeholder: T("Bottom text"), enterKeyHint: "done" });
    // Speed tab (video and GIF).
    const speedBtns = FX.SPEEDS.map((v) => ({ v, b: h("button", { textContent: (v === 0.5 ? "½" : String(v)) + "×", onclick: () => setFx({ speed: v }) }) }));
    const dirBtns = FX.DIRS.map((d) => ({ id: d.id, b: h("button", { textContent: d.label, onclick: () => setFx({ dir: d.id }) }) }));
    const speedNote = h("div", { class: "muted", style: "margin-top:10px" });

    // Slides tab: how one photo turns into the next, and when.
    const transBtns = WAAS.slides.TRANSITIONS.map((x) => ({ id: x.id, b: chipBtn(null, x.label, () => setSlideOpts({ trans: x.id })) }));
    const timingBtns = WAAS.slides.TIMINGS.map((x) => ({ id: x.id, b: h("button", { textContent: x.label, onclick: () => setSlideOpts({ timing: x.id }) }) }));
    const slideNote = h("div", { class: "muted", style: "margin-top:10px" });
    // Cut out tab (photos): remove the background on the phone, then a white outline and a shadow.
    const canCut = () => { const A = bridge(); return !!(A && typeof A.cutout === "function"); };
    // GIFs and videos: every frame, in batches (an app that can do it).
    const canCutMoving = () => { const A = bridge(); return !!(A && typeof A.cutoutMasks === "function"); };
    const CUT = { working: false, msg: "", progress: "", cache: new Map() };
    // Adjusting the cut-out by hand (see «adjusting a photo's cut-out» below).
    const CE = { on: false, closing: false, tool: "remove", size: 0.05, ptrs: new Map(), undo: [], redo: [], sh: null, view: { z: 1, x: 0.5, y: 0.5 } };
    // YouTube in the sound search (see «YouTube» below). site: where the search box looks.
    const YT = { site: store.get("waas-sound-site", "memes"), q: null, find: 0, tok: 0, items: [], rows: [], next: null, loading: false, sel: null, tr: null, pl: null, pos: 0, want: false, len: 3, err: "", linked: "" };
    const cutStop = h("button", { class: "link", style: "display:none;margin-top:6px" }, T("Cancel"));
    // Video: a new trim may reach parts that were not cut out yet.
    const cutRest = h("button", { class: "btn", style: "display:none;margin-top:10px" });
    const trimCutNote = h("div", { class: "note", style: "display:none;margin-top:10px" });
    const trimCutRest = h("button", { class: "btn", style: "margin-top:8px" });
    const cutBtn = h("button", { class: "big alt" }, ic("scissors"), T("Remove the background"));
    const cutNote = h("div", { class: "muted", style: "margin-top:8px" });
    const outlineBtns = FX.OUTLINES.map((o) => ({ id: o.id, b: h("button", { textContent: o.label, onclick: () => setEdge({ outline: o.id }) }) }));
    const shadowBtn = toggleBtn("shadow", T("Shadow"), () => setEdge({ shadow: !curEdge().shadow }));
    const edgeBox = h("div", null,
      h("label", { class: "f", style: "margin-top:0" }, T("White outline")), h("div", { class: "seg" }, outlineBtns.map((x) => x.b)),
      h("div", { class: "tlist", style: "margin-top:6px" }, shadowBtn));
    const origLink = h("button", { class: "link", style: "margin-top:6px" }, ic("reset"), T("Back to the original photo"));
    const panes = {
      cut: h("div", { class: "pane" }, cutBtn, edgeBox, origLink, cutNote, cutStop, cutRest),
      parts: h("div", { class: "pane" }), // filled in «moving parts» below
      slides: h("div", { class: "pane" },
        h("label", { class: "f", style: "margin-top:0" }, T("Transition")), h("div", { class: "chips" }, transBtns.map((x) => x.b)),
        h("label", { class: "f", style: "margin-top:12px" }, T("Change photo")), h("div", { class: "seg" }, timingBtns.map((x) => x.b)), slideNote),
      trim: h("div", { class: "pane" }, vTrim.el, trimCutNote),
      crop: h("div", { class: "pane" }, h("div", { class: "seg" }, fitBtn, fillBtn),
        h("div", { class: "tlist" }, mirrorBtn, flipBtn),
        tip(T("Pinch to zoom and drag the picture inside the square. Anything outside the picture stays transparent."))),
      filters: h("div", { class: "pane" }, h("div", { class: "tiles" }, tiles.map((x) => x.b))),
      animate: h("div", { class: "pane" },
        h("label", { class: "f", style: "margin-top:0" }, T("Motion")), h("div", { class: "chips" }, motionBtns.map((x) => x.b)), pulseNote,
        h("label", { class: "f", style: "margin-top:16px" }, T("Fades (combine any)")), h("div", { class: "tlist" }, fadeBtns.map((x) => x.b))),
      text: h("div", { class: "pane" }, topInput, h("div", { style: "height:8px" }), botInput,
        tip(T("White capitals with a black outline, the classic meme style. Long text shrinks to fit."))),
      speed: h("div", { class: "pane" },
        h("label", { class: "f", style: "margin-top:0" }, T("Speed")), h("div", { class: "seg" }, speedBtns.map((x) => x.b)),
        h("label", { class: "f", style: "margin-top:12px" }, T("Direction")), h("div", { class: "seg" }, dirBtns.map((x) => x.b)), speedNote),
    };
    const TABS = [["slides", T("Slides")], ["trim", T("Trim")], ["crop", T("Crop")], ["cut", T("Cut out")], ["parts", T("Parts")], ["filters", T("Filters")], ["animate", T("Animate")], ["text", T("Text")], ["speed", T("Speed")]];
    const TAB_ICON = { slides: "slides", trim: "trim", crop: "crop", cut: "scissors", parts: "parts", filters: "filters", animate: "animate", text: "text", speed: "gauge" };
    const tabBtns = Object.fromEntries(TABS.map(([id, label]) => [id, h("button", { class: "tab", onclick: () => { S.tab = id; refresh(); if (id === "filters") drawTiles(); } }, ic(TAB_ICON[id]), label)]));
    const fxSummary = h("span", { class: "muted grow" });
    const fxReset = h("button", { class: "link", textContent: T("Reset effects") });
    // Right under the square: preview play button, the active effects and «Reset».
    const fxBar = h("div", { class: "fxbar" }, playFab, fxSummary, fxReset);
    // The square and its ▶ stay at the top while you scroll through the effects below them.
    const stage = h("div", { class: "stage" }, cropBox, fxBar);
    const framing = h("div", { style: "display:none" }, stage, slideBox, toSlidesLink, h("div", { class: "tabs" }, Object.values(tabBtns)), Object.values(panes));
    picBtn.addEventListener("click", () => picInput.click());
    // Several photos at once make a slideshow (videos and sounds among them are left out).
    const pickFiles = (fs) => {
      if (!fs.length) return;
      const stills = fs.filter((f) => !isVideoFile(f) && !isAudioFile(f));
      if (fs.length > 1 && stills.length > 1) return setSlides(stills, { skipped: fs.length - stills.length });
      return setVisual(stills[0] || fs[0]);
    };
    picInput.addEventListener("change", () => {
      const fs = [...(picInput.files || [])];
      picInput.value = "";
      pickFiles(fs);
    });
    toSlidesLink.addEventListener("click", () => addInput.click());
    remixLink.addEventListener("click", () => openLibrary("chat"));
    addInput.addEventListener("change", () => {
      const fs = [...(addInput.files || [])].filter((f) => !isVideoFile(f) && !isAudioFile(f));
      addInput.value = "";
      if (fs.length) addSlides(fs);
    });
    vTrim.onChange(refresh);
    // «Your latest stickers» on the first screen: tap one to open it in My stickers.
    const RECENT = { done: false, urls: [], gen: 0 };
    async function loadRecent() {
      RECENT.done = true;
      const gen = ++RECENT.gen;
      let items = [];
      try { items = WAAS.lib ? await WAAS.lib.list() : []; } catch (e) { log("warn", "ui:recent", e); }
      if (gen !== RECENT.gen) return;
      RECENT.urls.forEach((u) => URL.revokeObjectURL(u));
      RECENT.urls = [];
      const list = items.filter((it) => it.thumb).slice(0, 10);
      recentBox.style.display = list.length && !S.visual ? "" : "none";
      recentStrip.replaceChildren(...list.map((it) => {
        const u = URL.createObjectURL(it.thumb);
        RECENT.urls.push(u);
        const b = h("button", { class: "rtile", "aria-label": T("Sticker from ") + fmtDate(it.created) }, h("img", { src: u, alt: "" }));
        b.addEventListener("click", () => { openLibrary("mine"); openDetail(it.id); });
        return b;
      }));
    }
    recentAll.addEventListener("click", () => openLibrary("mine"));
    const picHead = h("div", { class: "pichead" }, picBtn, picInfo);
    // Not linked yet (WhatsApp shows its login page): say so, and open the step-by-step guide (link.js).
    const showHow = () => { hide(); if (WAAS.link) WAAS.link.open(); };
    const waHow = h("button", { class: "link", style: "padding:4px 0;min-height:0", onclick: showHow }, T("Show me how"));
    const linkHelp = h("div", { class: "note linkhelp", style: "display:none;margin-bottom:14px" },
      h("b", null, T("WhatsApp isn't linked yet")), h("div", null, T("You can make stickers now, but to send them, link this app to your WhatsApp. It takes about a minute.")),
      h("button", { class: "link", onclick: showHow }, ic("right"), T("Show me how")));
    const picSection = h("section", { class: "picsec" }, linkHelp, hero, h("h2", null, h("span", { class: "n" }, "1"), T("Picture & effects")), picHead, remixLink, picTip, recentBox, framing, picInput, addInput);

    // ---------------------------------------------------------------- effects: state and live preview
    const fxNow = () => FX.forKind(S.fx, S.visual ? S.visual.kind : "image");
    const isStill = (kind) => kind === "image" || kind === "slides";
    // «Cut out»: a photo's background (in the app), or an outline for a see-through picture; a GIF's or a
    // video's background, frame by frame.
    const isMoving = (v) => !!(v && (v.kind === "gif" || v.kind === "video"));
    const cutOk = () => !!(S.visual && ((S.visual.kind === "image" && (canCut() || S.visual.alpha || S.visual.edge)) || (isMoving(S.visual) && (canCutMoving() || S.visual.matte))));
    const tabsFor = (kind) => TABS.map(([id]) => id).filter((id) => (id !== "trim" || kind === "video") && (id !== "speed" || !isStill(kind)) && (id !== "slides" || kind === "slides") && (id !== "cut" || cutOk()) && (id !== "parts" || isStill(kind)));
    // Preview: «▶» plays the sticker as it will be: picture with its effects, looping, with the exact sound.
    // A GIF also plays on its own (silently) while the preview is off, at the chosen speed and direction.
    const PV = { raf: 0, playing: false, starting: false, tok: 0, t0: 0, L: 3, amb0: performance.now(), key: null, canPlay: false };
    const picEl = () => (!S.visual ? picImg : S.visual.kind === "video" ? (S.visual.matte ? matteCanvas : vTrim.media) : S.visual.kind === "gif" && S.gif ? gifCanvas : picImg);
    function setFx(patch) {
      S.fx = FX.normalize({ ...S.fx, ...patch });
      const anim = FX.isAnimated(S.fx);
      // Show a newly chosen moving effect right away.
      const moving = anim && ("motion" in patch || "fadeIn" in patch || "fadeOut" in patch || "fadeBW" in patch || patch.filter === "rainbow");
      if (moving && S.visual && !PV.playing) startPreview();
      if ("top" in patch || "bottom" in patch) drawCap();
      log("info", "ui:effects", { [Object.keys(patch)[0]]: Object.values(patch)[0] });
      renderPreview();
      kick();
      refresh();
    }
    fxReset.addEventListener("click", () => {
      noteNow(); // a change made just before stays one Undo away
      S.fx = FX.normalize({});
      if (S.parts.length) { S.parts = []; PT.sel = -1; PT.mode = null; PT.overKey = ""; }
      if (S.visual && S.visual.kind === "slides") for (const x of S.visual.slides) x.parts = [];
      topInput.value = botInput.value = "";
      drawCap(); renderPreview(); refresh();
      ptoast(T("Effects reset"), true);
    });
    const onText = () => {
      S.fx = FX.normalize({ ...S.fx, top: topInput.value, bottom: botInput.value });
      drawCap();
      softRefresh();
    };
    topInput.addEventListener("input", onText);
    botInput.addEventListener("input", onText);
    const loadFont = () => FX.loadFont().then(drawCap);
    topInput.addEventListener("focus", loadFont);
    botInput.addEventListener("focus", loadFont);
    topInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); botInput.focus(); } });
    botInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); botInput.blur(); } });

    // Loudness of the chosen sound, for «Pulse to sound» in the preview (the sticker uses the exact sound).
    let peakCache = { key: "", max: 1 };
    function soundPeaks() {
      let o = null;
      if (S.audioMode === "own" && S.videoAudio && S.visual && S.visual.kind === "video") o = { peaks: S.videoAudio.peaks, dur: S.videoAudio.duration, start: vTrim.start, len: vTrim.len, rate: fxNow().speed };
      else if (aTrim.loaded && aTrim.peaks && S.audioFileFrom === S.audioMode) o = { peaks: aTrim.peaks, dur: aTrim.dur, start: aTrim.start, len: aTrim.len, rate: 1 };
      if (!o || !o.dur) return null;
      const key = [o.dur, o.start, o.len, o.peaks.length].join();
      if (peakCache.key !== key) {
        const n = o.peaks.length;
        let max = 0;
        for (let i = Math.floor((o.start / o.dur) * n); i < Math.min(n, Math.ceil(((o.start + o.len) / o.dur) * n)); i++) max = Math.max(max, o.peaks[i]);
        peakCache = { key, max: max || 1 };
      }
      o.max = peakCache.max;
      return o;
    }
    function envAt(t) {
      // The rendered sticker sound when it is ready (exact), else the waveform of the raw sound.
      if (SND.pcm && SND.env && SND.key === S.sndKey) return SND.env[Math.min(SND.env.length - 1, Math.max(0, Math.floor(t * 30)))];
      const o = soundPeaks();
      if (!o) return null;
      const x = t * o.rate;
      if (x > o.len) return 0;
      const v = o.peaks[Math.min(o.peaks.length - 1, Math.floor(((o.start + x) / o.dur) * o.peaks.length))] / o.max;
      return v * v;
    }
    const clock = () => Math.max(0, (performance.now() - PV.t0) / 1000);
    // Sticker time shown in the square, or null to show the picture still (while framing or paused).
    function previewT() {
      if (!S.visual || ptrs.size) return null;
      if (PV.playing) return clock() % PV.L;
      if (S.visual.kind === "video") {
        const m = vTrim.media;
        return m.paused ? null : Math.max(0, (m.currentTime - vTrim.offset - vTrim.start) / fxNow().speed);
      }
      return null;
    }
    // GIF frame for the current time: picture time → source time (speed, reverse, boomerang).
    function drawGif() {
      const g = S.gif;
      if (!g || !g.frames.length) return;
      const fx = fxNow(), len = g.duration || 0.1, disp = FX.displayLen(len, fx);
      const t = PV.playing ? clock() % PV.L : (performance.now() - PV.amb0) / 1000;
      const src = FX.srcTime(t % disp, len, fx);
      let lo = 0, hi = g.frames.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (g.frames[mid].t <= src + 1e-6) lo = mid; else hi = mid - 1; }
      if (lo !== g.idx) {
        const ctx = gifCanvas.getContext("2d"), mt = S.visual && S.visual.matte;
        ctx.clearRect(0, 0, gifCanvas.width, gifCanvas.height);
        if (mt) WAAS.matte.compose(ctx, g.frames[lo].bmp, gifCanvas.width, gifCanvas.height, mt.M, WAAS.matte.pick(mt.M, g.frames[lo].t), mt.outline, mt.shadow);
        else ctx.drawImage(g.frames[lo].bmp, 0, 0);
        g.idx = lo;
        g.draws++;
      }
    }
    // The video follows the preview clock (forwards; reverse and boomerang show in the sticker).
    function syncVideo() {
      const m = vTrim.media, fx = fxNow(), len = vTrim.len;
      if (!len) return;
      const tp = (clock() % PV.L) % FX.displayLen(len, fx);
      const want = vTrim.offset + vTrim.start + ((tp * fx.speed) % len);
      if (m.playbackRate !== fx.speed) m.playbackRate = fx.speed;
      if (m.paused) m.play().catch(() => {});
      if (!m.seeking && Math.abs(m.currentTime - want) > 0.25) m.currentTime = want;
    }
    // The cut-out video's current frame (redrawn when the frame, the outline or the shadow changes).
    let matteKey = "";
    function drawMatteVideo() {
      const v = S.visual, mt = v && v.matte, m = vTrim.media;
      if (!mt || v.kind !== "video" || m.readyState < 2) return;
      const key = [m.currentTime.toFixed(3), mt.outline, mt.shadow, mt.M.n, matteCanvas.width].join("|");
      if (key === matteKey) return;
      matteKey = key;
      const ctx = matteCanvas.getContext("2d");
      ctx.clearRect(0, 0, matteCanvas.width, matteCanvas.height);
      try { WAAS.matte.compose(ctx, m, matteCanvas.width, matteCanvas.height, mt.M, WAAS.matte.pick(mt.M, m.currentTime - vTrim.offset), mt.outline, mt.shadow); } catch (e) { matteKey = ""; }
    }
    // Shows the video plain or through its cut-out (same place, size and effects).
    function showMatte() {
      const v = S.visual, on = !!(v && v.kind === "video" && v.matte);
      if (on) {
        const i = v.info, k = Math.min(1, 720 / Math.max(i.width, i.height));
        const W = Math.max(1, Math.round(i.width * k)), H = Math.max(1, Math.round(i.height * k));
        if (matteCanvas.width !== W || matteCanvas.height !== H) { matteCanvas.width = W; matteCanvas.height = H; }
      }
      matteKey = "";
      matteCanvas.style.display = on ? "" : "none";
      vTrim.media.style.visibility = on ? "hidden" : "";
      const off = on ? vTrim.media : matteCanvas;
      off.style.transform = off.style.filter = off.style.opacity = "";
      if (S.gif) S.gif.idx = -1;
      applyCrop();
    }
    function renderPreview() {
      if (!S.visual) return;
      if (S.visual.kind === "gif") drawGif();
      if (S.visual.kind === "video" && S.visual.matte) drawMatteVideo();
      if (PV.playing && S.visual.kind === "video") syncVideo();
      const t = previewT();
      const st = FX.at(fxNow(), t == null ? 0 : t, PV.L, t == null ? null : envAt(t), t == null);
      // A playing slideshow is drawn whole on its canvas; paused, the square shows the photo being framed.
      // In Parts, a slideshow plays just the photo being edited, with its parts.
      const showSlides = S.visual.kind === "slides" && t != null && !editingParts() && drawSlides(t);
      slideCanvas.style.display = showSlides ? "" : "none";
      // A photo with moving parts plays bent by them (paused, the square shows the photo to frame and edit).
      const showWarp = !showSlides && t != null && partsOn() && PARTS.active(S.parts) && drawWarp(t);
      warpCanvas.style.display = showWarp ? "" : "none";
      picImg.style.visibility = showSlides || showWarp ? "hidden" : "";
      const el = showSlides ? slideCanvas : showWarp ? warpCanvas : picEl();
      const B = cropBox.clientWidth;
      el.style.transformOrigin = `${B / 2 - (parseFloat(el.style.left) || 0)}px ${B / 2 - (parseFloat(el.style.top) || 0)}px`;
      el.style.transform = FX.cssTransform(st, B);
      el.style.filter = st.filter;
      el.style.opacity = String(st.alpha);
      capCanvas.style.opacity = String(st.alpha);
      const playing = PV.playing || (S.visual.kind === "video" && !vTrim.media.paused);
      if (playFab.dataset.st !== (PV.starting ? "w" : playing ? "p" : "s")) { playFab.dataset.st = PV.starting ? "w" : playing ? "p" : "s"; if (PV.starting) playFab.textContent = "…"; else lab(playFab, playing ? "pause" : "play"); }
      playFab.style.display = PV.canPlay || playing ? "" : "none";
      cropHint.style.display = FX.hasText(S.fx) || editingParts() ? "none" : "";
      drawParts();
      partHints();
    }
    // What the square says while a Parts tool is in use, and its «Done».
    function partHints() {
      if (CE.on) {
        const cs = CE.sh, more = !!cs && cs.shapes.length > 1;
        partHint.textContent = CE.closing ? T("Saving the cut-out…") : cs && cs.running ? (cs.waiting ? T("Looking at the picture… (a few seconds)") : T("Finding the shape…")) : ceTool().hint;
        partHint.style.display = partDone.style.display = "";
        partSize.style.display = more ? "" : "none";
        pUndoTap.style.display = "none";
        pSmaller.style.display = pBigger.style.display = "";
        pSmaller.disabled = !more || cs.running || cs.idx <= 0;
        pBigger.disabled = !more || cs.running || cs.idx >= cs.shapes.length - 1;
        partDone.disabled = G.busy;
        pZoom.style.display = CE.view.z > 1.01 ? "" : "none";
        lab(pZoom, "zoomOut", T("{0}× · Zoom out", WAAS.i18n.num(CE.view.z.toFixed(1))));
        pZoom.style.bottom = more ? "56px" : "";
        return;
      }
      partDone.disabled = false;
      const sh = PT.mode === "shape" ? PT.shape : null;
      partHint.textContent = PT.rec ? T("● Recording: move your finger, lift to stop") : PT.mode === "act" && editingParts() ? (PV.playing ? T("Press the part and move it") : PV.starting ? T("Starting the preview…") : T("Press the part to play it"))
        : PT.mode === "place" && editingParts() ? (smartOn() ? T("Tap what should move: a hand, a head, a person…") : T("Tap what should move"))
        : sh && editingParts() ? (sh.waiting ? T("Looking at the picture… (a few seconds)") : sh.running ? T("Finding the shape…") : T("Tap outside it to add more · inside to take away"))
        : PT.mode === "paint" && editingParts() ? T("Paint over more that should move") : PT.mode === "erase" && editingParts() ? T("Paint over what should stay still") : "";
      partHint.style.display = partHint.textContent ? "" : "none";
      partDone.style.display = PT.mode && editingParts() ? "" : "none";
      const shapes = sh && sh.res ? sh.res.shapes.length : 0;
      partSize.style.display = sh && editingParts() && (shapes > 1 || sh.pts.length > 1) ? "" : "none";
      pSmaller.style.display = pBigger.style.display = shapes > 1 ? "" : "none";
      pSmaller.disabled = !shapes || sh.idx <= 0 || sh.running;
      pBigger.disabled = !shapes || sh.idx >= shapes - 1 || sh.running;
      pUndoTap.style.display = sh && sh.pts.length > 1 ? "" : "none";
      pUndoTap.disabled = !!(sh && sh.running);
      const zoomed = !!PT.vz && editingParts();
      pZoom.style.display = zoomed ? "" : "none";
      if (zoomed) {
        lab(pZoom, "zoomOut", T("{0}× · Zoom out", WAAS.i18n.num(PT.vz.k < 9.95 ? PT.vz.k.toFixed(1) : Math.round(PT.vz.k))));
        pZoom.style.bottom = partSize.style.display === "none" ? "" : "56px";
      }
    }
    const wantsLoop = () => visible && S.visual && (PV.playing || (S.visual.kind === "gif" && S.gif) || (S.visual.kind === "video" && !vTrim.media.paused));
    function loop() {
      PV.raf = 0;
      renderPreview();
      if (wantsLoop()) PV.raf = requestAnimationFrame(loop);
    }
    const kick = () => { if (!PV.raf) PV.raf = requestAnimationFrame(loop); };
    vTrim.media.addEventListener("play", kick);
    vTrim.media.addEventListener("pause", () => requestAnimationFrame(renderPreview));

    // ---------------------------------------------------------------- sound playback (preview)
    // The sticker's sound is rendered with its effects (same code as the sticker), cached, and played
    // with Web Audio: alone («▶» in Sound) or with the picture («▶» under the square).
    const SND = { key: null, pcm: null, env: null, job: null, jobKey: null, timer: 0 };
    const layKey = (a) => (a.layers ? [a.layers.map((x) => [fileId(x.file), x.at, x.start, x.len, x.vol]), a.bgVol] : null);
    const sndKeyOf = (p) => (!p || p.missing || p.silent ? null : JSON.stringify([fileId(p.audio.file), +p.audio.start.toFixed(3), +p.audio.srcDur.toFixed(3), p.audio.tfx, p.audio.afx, +p.audio.plan.rate.toFixed(5), +p.audio.plan.total.toFixed(4), layKey(p.audio)]));
    function sound() {
      const p = params(), key = sndKeyOf(p);
      if (!key) return Promise.resolve(null);
      if (SND.key === key && SND.pcm) return Promise.resolve(SND);
      if (SND.jobKey === key && SND.job) return SND.job;
      SND.jobKey = key;
      SND.job = (async () => {
        try {
          const pcm = await WAAS.renderSound(p.audio, p.audio.file !== p.visual.file ? 8 : 0);
          const env = WAAS.soundEnvelope(pcm, Math.max(1, Math.ceil((pcm.length / AFX.SR) * 30)), 30);
          if (SND.jobKey === key) Object.assign(SND, { key, pcm, env, jobKey: null, job: null });
          return { key, pcm, env };
        } catch (e) {
          log("warn", "ui:sound-render", e);
          if (SND.jobKey === key) { SND.jobKey = null; SND.job = null; }
          return null;
        }
      })();
      return SND.job;
    }
    const AU = { ctx: null, src: null, kind: null, key: null };
    // Plays samples; loopLen > 0 loops them every loopLen seconds. Returns the delay until they are heard.
    function playPcm(pcm, kind, key, loopLen = 0) {
      stopPcm();
      try {
        if (!AU.ctx) AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (AU.ctx.state === "suspended") AU.ctx.resume();
        const ctx = AU.ctx, sr = AFX.SR;
        const buf = ctx.createBuffer(1, Math.max(pcm.length, loopLen ? Math.round(loopLen * sr) : 0, 1), sr);
        buf.copyToChannel(pcm, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        if (loopLen) { src.loop = true; src.loopStart = 0; src.loopEnd = loopLen; }
        src.connect(ctx.destination);
        src.onended = () => { if (AU.src === src) { AU.src = null; AU.kind = null; soundBtn(); } };
        const lead = 0.08;
        src.start(ctx.currentTime + lead);
        Object.assign(AU, { src, kind, key, t0: ctx.currentTime + lead, loopLen, off: 0 });
        soundBtn();
        return lead + (ctx.outputLatency || ctx.baseLatency || 0);
      } catch (e) {
        log("warn", "ui:sound-play", e);
        return 0;
      }
    }
    function stopPcm() {
      const src = AU.src;
      Object.assign(AU, { src: null, kind: null, key: null });
      if (src) try { src.stop(); } catch (e) { /* already stopped */ }
      soundBtn();
    }
    async function startPreview() {
      if (!S.visual) return;
      stopAll();
      const tok = ++PV.tok;
      PV.starting = true;
      renderPreview();
      const snd = await sound();
      if (tok !== PV.tok || !visible) return;
      PV.starting = false;
      PV.playing = true;
      PV.key = (snd ? snd.key : "") + "|" + PV.L.toFixed(3);
      if (S.visual.kind === "video") { const m = vTrim.media; m.muted = true; m.playbackRate = fxNow().speed; m.currentTime = vTrim.offset + vTrim.start; }
      const delay = snd && snd.pcm ? playPcm(snd.pcm, "preview", PV.key, PV.L) : 0;
      PV.t0 = performance.now() + delay * 1000;
      renderPreview();
      kick();
    }
    function stopPreview() {
      PV.tok++;
      const was = PV.playing || PV.starting;
      PV.playing = PV.starting = false;
      if (AU.kind === "preview") stopPcm();
      if (was && S.visual && S.visual.kind === "video") { vTrim.media.pause(); vTrim.setMuted(S.audioMode !== "own"); }
      renderPreview();
    }
    function stopAll() { if (YT.want) { ytPause(); ytRefresh(); } stopPreview(); stopPcm(); SP.tok++; SP.starting = false; soundBtn(); }
    playFab.addEventListener("click", () => {
      if (!S.visual) return;
      if (PV.playing || PV.starting || (S.visual.kind === "video" && !vTrim.media.paused)) { vTrim.stop(); stopPreview(); }
      else startPreview();
    });
    // Caption overlay, drawn with the sticker's own text code at the screen's resolution.
    function drawCap() {
      const B = cropBox.clientWidth;
      if (!B) return;
      const px = Math.round(B * Math.min(3, (window.devicePixelRatio || 1) * (parseFloat(host.style.zoom) || 1)));
      if (capCanvas.width !== px) { capCanvas.width = px; capCanvas.height = px; }
      const ctx = capCanvas.getContext("2d");
      ctx.clearRect(0, 0, px, px);
      if (S.visual && FX.hasText(S.fx)) FX.drawCaption(ctx, S.fx, px);
    }
    // Filter tiles: a small snapshot of the framed picture, drawn once per filter.
    function drawTiles() {
      const v = S.visual, d = srcDims();
      if (!v || !d) return;
      const el = picEl();
      if (v.kind === "video" ? el.readyState < 2 : el === gifCanvas ? S.gif.idx < 0 : !el.complete) return;
      const N = 148, snap = new OffscreenCanvas(N, N), sx = snap.getContext("2d");
      const k = Math.min(N / d.w, N / d.h) * S.crop.z, w = d.w * k, hh = d.h * k;
      try { sx.drawImage(el, N / 2 - S.crop.cx * w, N / 2 - S.crop.cy * hh, w, hh); } catch (e) { return; }
      for (const { f, c } of tiles) {
        const ctx = c.getContext("2d");
        ctx.clearRect(0, 0, N, N);
        ctx.filter = f.id === "rainbow" ? "saturate(1.6) hue-rotate(140deg)" : f.css || "none";
        ctx.drawImage(snap, 0, 0);
        ctx.filter = "none";
      }
    }
    const tilesSoon = () => { if (S.tab === "filters") requestAnimationFrame(drawTiles); };
    picImg.addEventListener("load", () => { drawCap(); tilesSoon(); });
    vTrim.media.addEventListener("seeked", () => { if (vTrim.media.paused) { if (S.visual && S.visual.matte) renderPreview(); tilesSoon(); } });
    vTrim.media.addEventListener("loadeddata", () => { if (S.visual && S.visual.matte) renderPreview(); });

    // Crop = { z, cx, cy }: zoom relative to "fit", and the picture point (0..1) at the centre of the sticker.
    const srcDims = () => {
      const i = S.visual && S.visual.info;
      return i && i.width && i.height ? { w: i.width, h: i.height } : null;
    };
    const FIT = () => ({ z: 1, cx: 0.5, cy: 0.5 });
    const FILL = () => { const d = srcDims(); return { z: d ? Math.max(d.w, d.h) / Math.min(d.w, d.h) : 1, cx: 0.5, cy: 0.5 }; };
    const sameCrop = (a, b) => Math.abs(a.z - b.z) < 0.01 && Math.abs(a.cx - b.cx) < 0.005 && Math.abs(a.cy - b.cy) < 0.005;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    S.crop = FIT();

    function applyCrop() {
      const d = srcDims();
      const B = cropBox.clientWidth;
      if (!d || !B) return;
      // While editing parts the square may be zoomed in (the view only: the framing stays as it is).
      const c = vCrop(), base = Math.min(B / d.w, B / d.h) * c.z;
      const w = d.w * base, hh = d.h * base;
      const el = picEl();
      el.style.width = w + "px";
      el.style.height = hh + "px";
      el.style.left = B / 2 - c.cx * w + "px";
      el.style.top = B / 2 - c.cy * hh + "px";
      capCanvas.style.visibility = c === S.crop ? "" : "hidden";
      PT.vcKey = JSON.stringify(c);
      cropZoom.textContent = Math.round(S.crop.z * 100) + "%";
      renderPreview();
    }
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { applyCrop(); drawCap(); }).observe(cropBox);
    const setCrop = (c, remember) => {
      S.crop = c;
      if (remember) store.set("waas-framing", remember);
      applyCrop();
      tilesSoon();
      refresh();
    };
    fitBtn.addEventListener("click", () => setCrop(FIT(), "ajustar"));
    fillBtn.addEventListener("click", () => setCrop(FILL(), "recortar"));

    // Gestures: one finger pans, two fingers pinch-zoom around their midpoint, double-tap toggles fit/fill,
    // mouse wheel zooms (desktop). The picture point under the fingers stays under the fingers.
    const ptrs = new Map();
    let gest = null, lastTap = 0, refreshTimer = 0;
    const localPt = (ev) => {
      const r = cropBox.getBoundingClientRect();
      const k = r.width / (cropBox.clientWidth || r.width) || 1;
      return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k };
    };
    const centroid = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const beginGesture = () => {
      const pts = [...ptrs.values()];
      if (!pts.length) { gest = null; return; }
      const c = centroid(pts);
      gest = { crop: { ...S.crop }, c, d: pts.length > 1 ? dist(pts[0], pts[1]) : 0, n: pts.length, t0: gest && gest.t0 || performance.now(), start: gest && gest.start || c, moved: gest ? gest.moved : 0 };
    };
    // Moves/zooms so that the picture point that was under `from` (at gesture start) ends up under `to`.
    const transformTo = (base, from, to, z) => {
      const d = srcDims();
      const B = cropBox.clientWidth;
      if (!d || !B) return base;
      const unit = Math.min(B / d.w, B / d.h);
      const w0 = d.w * unit * base.z, h0 = d.h * unit * base.z;
      const zz = clamp(z, 0.2, 12);
      const w1 = d.w * unit * zz, h1 = d.h * unit * zz;
      const px = base.cx + (from.x - B / 2) / w0, py = base.cy + (from.y - B / 2) / h0;
      return { z: zz, cx: clamp(px - (to.x - B / 2) / w1, 0, 1), cy: clamp(py - (to.y - B / 2) / h1, 0, 1) };
    };
    const softRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 120); };
    const hideHint = () => { if (cropHint.style.opacity !== "0") { cropHint.style.opacity = "0"; store.set("waas-crop-hint", 1); } };
    if (store.get("waas-crop-hint", 0)) cropHint.style.opacity = "0";
    cropBox.addEventListener("pointerdown", (ev) => {
      if (!S.visual || G.busy) return;
      if (CE.on) { ceDown(ev); return; }
      if (editingParts()) { partsDown(ev); return; }
      try { cropBox.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      ptrs.set(ev.pointerId, localPt(ev));
      beginGesture();
      cropBox.classList.add("active");
      renderPreview();
      ev.preventDefault();
    });
    cropBox.addEventListener("pointermove", (ev) => {
      if (CE.on) { ceMove(ev); return; }
      if (PT.ptrs.has(ev.pointerId) || (editingParts() && (PT.mode === "paint" || PT.mode === "erase") && ev.pointerType === "mouse")) { partsMove(ev); return; }
      if (!ptrs.has(ev.pointerId) || !gest) return;
      ptrs.set(ev.pointerId, localPt(ev));
      const pts = [...ptrs.values()];
      const c = centroid(pts);
      const z = gest.n > 1 && pts.length > 1 && gest.d > 0 ? gest.crop.z * (dist(pts[0], pts[1]) / gest.d) : gest.crop.z;
      S.crop = transformTo(gest.crop, gest.c, c, z);
      gest.moved = Math.max(gest.moved, dist(c, gest.start));
      if (gest.moved > 6) hideHint();
      applyCrop();
      softRefresh();
    });
    const endPtr = (ev) => {
      if (CE.ptrs.has(ev.pointerId)) { ceUp(ev); return; }
      if (PT.ptrs.has(ev.pointerId)) { partsUp(ev); return; }
      if (!ptrs.has(ev.pointerId)) return;
      ptrs.delete(ev.pointerId);
      if (ptrs.size) { beginGesture(); return; }
      const g = gest;
      gest = null;
      cropBox.classList.remove("active");
      tilesSoon();
      renderPreview();
      if (g && g.n === 1 && g.moved < 8 && performance.now() - g.t0 < 300) {
        const now = performance.now();
        if (now - lastTap < 350) { lastTap = 0; hideHint(); setCrop(sameCrop(S.crop, FIT()) ? FILL() : FIT()); return; }
        lastTap = now;
      }
      refresh();
    };
    cropBox.addEventListener("pointerup", endPtr);
    cropBox.addEventListener("pointercancel", endPtr);
    cropBox.addEventListener("wheel", (ev) => {
      if (!S.visual || G.busy) return;
      ev.preventDefault();
      if (CE.on) { ceWheel(ev); return; }
      if (editingParts()) { partsWheel(ev); return; }
      const p = localPt(ev);
      S.crop = transformTo(S.crop, p, p, S.crop.z * Math.exp(-ev.deltaY * 0.0015));
      hideHint();
      applyCrop();
      softRefresh();
    }, { passive: false });

    // ---------------------------------------------------------------- slideshow
    const fillFor = (info) => ({ z: info && info.width && info.height ? Math.max(info.width, info.height) / Math.min(info.width, info.height) : 1, cx: 0.5, cy: 0.5 });
    const newSlide = (file, info, crop) => {
      const url = URL.createObjectURL(file);
      S.urls.push(url);
      return { file, info, crop: crop ? { ...crop } : fillFor(info), url, bmp: null, bmpP: null, sq: null, sqKey: "" };
    };
    // The slides with the framing of the one being edited (it lives in S.crop while you edit it).
    // Same for the moving parts: the photo being edited keeps them in S.parts.
    const slideList = () => S.visual.slides.map((x, i) => ({ file: x.file, info: x.info, crop: i === S.visual.sel ? { ...S.crop } : x.crop, parts: i === S.visual.sel ? S.parts : x.parts || [] }));
    // Every moving part of the sticker (all photos of a slideshow).
    const allParts = () => (!S.visual ? [] : S.visual.kind === "slides" ? slideList().flatMap((x) => x.parts) : S.visual.kind === "image" ? S.parts : []);
    const resetPartTools = () => { Object.assign(PT, { sel: -1, mode: null, shape: null, drag: null, rec: null, srcKey: "", planKey: "", plan: null, overKey: "", vz: null }); PT.ptrs.clear(); };
    // Shows slide i in the square for framing (the current framing is kept with its slide first).
    function showSlide(i, keep = true) {
      const v = S.visual;
      if (!v || v.kind !== "slides") return;
      if (keep && v.slides[v.sel]) { v.slides[v.sel].crop = { ...S.crop }; v.slides[v.sel].parts = S.parts; }
      const changed = v.sel !== Math.max(0, Math.min(v.slides.length - 1, i)) || !keep;
      v.sel = Math.max(0, Math.min(v.slides.length - 1, i));
      const x = v.slides[v.sel];
      v.file = x.file;
      v.info = x.info;
      S.crop = { ...x.crop };
      S.parts = x.parts || [];
      if (changed) resetPartTools();
      picImg.src = x.url;
      picImg.style.display = "";
      requestAnimationFrame(() => { applyCrop(); drawCap(); tilesSoon(); });
    }
    const selectSlide = (i) => { stopAll(); showSlide(i); refresh(); };
    function moveSlide(d) {
      const v = S.visual, j = v.sel + d;
      if (j < 0 || j >= v.slides.length) return;
      v.slides[v.sel].crop = { ...S.crop };
      v.slides[v.sel].parts = S.parts;
      [v.slides[v.sel], v.slides[j]] = [v.slides[j], v.slides[v.sel]];
      v.sel = j;
      refresh();
      requestAnimationFrame(() => { const th = slideStrip.children[j]; if (th) th.scrollIntoView({ block: "nearest", inline: "nearest" }); });
    }
    function removeSlide() {
      noteNow();
      const v = S.visual;
      stopAll();
      v.slides.splice(v.sel, 1);
      if (v.slides.length === 1) {
        // One photo left: a plain photo again.
        const x = v.slides[0];
        S.visual = { kind: "image", file: x.file, info: x.info };
        S.crop = { ...x.crop };
        S.parts = x.parts || [];
        resetPartTools();
        picImg.src = x.url;
        S.tab = "crop";
        requestAnimationFrame(() => { applyCrop(); drawCap(); tilesSoon(); });
        ptoast(T("One photo left: it's a photo sticker now"), true);
      } else {
        v.sel = Math.min(v.sel, v.slides.length - 1);
        showSlide(v.sel, false);
        ptoast(T("Photo removed"), true);
      }
      refresh();
    }
    slideLeft.addEventListener("click", () => moveSlide(-1));
    slideRight.addEventListener("click", () => moveSlide(1));
    slideDel.addEventListener("click", removeSlide);
    function setSlideOpts(patch) {
      S.slideOpts = { ...S.slideOpts, ...patch };
      if (patch.trans) store.set("waas-slide-trans", patch.trans);
      if (S.visual && !PV.playing) startPreview();
      refresh();
    }
    S.slideOpts.trans = store.get("waas-slide-trans", "fade");
    // Reads photos (already ours with o.own) and returns slides, or throws.
    async function readSlides(files, o) {
      const out = [];
      for (const f0 of files) {
        const f = o.own ? f0 : await ownCopy(f0);
        const info = await WAAS.probeImage(f);
        if (!info.width) throw new Error(f.name + T(" is not a picture"));
        out.push(newSlide(f, info));
      }
      return out;
    }
    async function setSlides(files, o = {}) {
      files = files.filter(Boolean);
      if (files.length > WAAS.slides.MAX) { o.skipped = (o.skipped || 0) + files.length - WAAS.slides.MAX; files = files.slice(0, WAAS.slides.MAX); }
      await run("picture", async () => {
        picInfo.textContent = T("Reading {0} photos…", files.length);
        let slides;
        try { slides = await readSlides(files, o); } catch (e) { picInfo.textContent = T("Could not read them: ") + friendly(e); log("error", "ui:slides-read", e); return; }
        clearVisual();
        S.visual = { kind: "slides", slides, sel: 0, file: slides[0].file, info: slides[0].info };
        showSlide(0, false);
        S.tab = "slides";
        if (S.audioMode === "own" || !S.audioMode) S.audioMode = "file";
        vTrim.setMuted(true);
        log("info", "ui:slides", { n: slides.length, skipped: o.skipped || 0 });
      });
      if (o.skipped) ptoast(o.skipped === 1 ? T("1 file left out (only photos, up to {0})", WAAS.slides.MAX) : T("{0} files left out (only photos, up to {1})", o.skipped, WAAS.slides.MAX));
    }
    // Adds photos after the current one (a single photo becomes the first slide).
    async function addSlides(files) {
      const v = S.visual;
      if (!v || !isStill(v.kind)) return;
      const have = v.kind === "slides" ? v.slides.length : 1;
      const room = WAAS.slides.MAX - have;
      if (room <= 0) { ptoast(T("A slideshow has up to {0} photos", WAAS.slides.MAX)); return; }
      await run("picture", async () => {
        let more;
        try { more = await readSlides(files.slice(0, room), {}); } catch (e) { ptoast(T("Could not add them: ") + friendly(e)); return; }
        stopAll();
        if (v.kind === "image") {
          const first = newSlide(v.file, v.info, S.crop);
          first.parts = S.parts;
          S.visual = { kind: "slides", slides: [first, ...more], sel: 0, file: v.file, info: v.info };
          showSlide(1, false);
          S.tab = "slides";
        } else {
          v.slides[v.sel].crop = { ...S.crop };
          v.slides[v.sel].parts = S.parts;
          v.slides.splice(v.sel + 1, 0, ...more);
          showSlide(v.sel + 1, false);
        }
      });
      if (files.length > room) ptoast(T("Added {0}: a slideshow has up to {1} photos", room, WAAS.slides.MAX));
    }
    // Preview: each slide framed as a square once (redrawn when its framing changes).
    const PSQ = 384;
    function slideSquare(x, crop) {
      if (!x.bmp) {
        if (!x.bmpP) {
          const w = x.info.width, hh = x.info.height, k = Math.min(1, 1024 / Math.max(w, hh));
          x.bmpP = createImageBitmap(x.file, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(hh * k)), resizeQuality: "medium" })
            .then((b) => { x.bmp = b; kick(); }, (e) => log("warn", "ui:slide-bitmap", e));
        }
        return null;
      }
      const key = [crop.z, crop.cx, crop.cy].map((n) => n.toFixed(4)).join();
      if (x.sqKey !== key) {
        if (!x.sq) x.sq = new OffscreenCanvas(PSQ, PSQ);
        const ctx = x.sq.getContext("2d");
        ctx.clearRect(0, 0, PSQ, PSQ);
        const w = x.info.width, hh = x.info.height, k = Math.min(PSQ / w, PSQ / hh) * (crop.z > 0 ? crop.z : 1);
        ctx.drawImage(x.bmp, PSQ / 2 - crop.cx * w * k, PSQ / 2 - crop.cy * hh * k, w * k, hh * k);
        x.sqKey = key;
      }
      return x.sq;
    }
    const slideWarpTmp = [];
    // A slide's whole photo, for filling in behind its cut-out parts (the same as the square shows while editing it).
    const slideSrc = (x) => (x.bmp ? { key: x.url, img: x.bmp } : null);
    function drawSlides(t) {
      const v = S.visual;
      const sq = v.slides.map((x, i) => slideSquare(x, i === v.sel ? S.crop : x.crop));
      if (sq.some((q) => !q)) return false;
      const B = cropBox.clientWidth;
      const px = Math.round(B * Math.min(2, (window.devicePixelRatio || 1) * (parseFloat(host.style.zoom) || 1)));
      if (!px) return false;
      if (slideCanvas.width !== px) { slideCanvas.width = px; slideCanvas.height = px; }
      const cuts = PV.cuts && PV.cuts.length === v.slides.length - 1 ? PV.cuts : WAAS.slides.cuts(v.slides.length, PV.L);
      // Photos with moving parts are bent first (only the one or two on screen).
      const st = WAAS.slides.at(t, cuts, S.slideOpts.trans, PV.L), lst = slideList();
      let slot = 0;
      for (const k of [st.a, st.b]) {
        if (k < 0 || !sq[k] || !PARTS.active(lst[k].parts)) continue;
        try {
          const x = v.slides[k], inp = partsInput(PV.L, lst[k].parts, lst[k].crop, { w: x.info.width, h: x.info.height }, slideSrc(x));
          const pk = JSON.stringify(inp.list) + "|" + PV.L.toFixed(3) + "|" + inp.ck + "|" + inp.hits.join() + "|" + (inp.fill ? inp.fill.key : "");
          if (x.planKey !== pk) { x.plan = PARTS.plan(inp.list, PV.L, inp); x.planKey = pk; }
          const c = PARTS.render(sq[k], x.plan, PARTS.stateAt(x.plan, t), PSQ);
          const tmp = slideWarpTmp[slot] || (slideWarpTmp[slot] = new OffscreenCanvas(PSQ, PSQ));
          slot++;
          const tx = tmp.getContext("2d");
          tx.clearRect(0, 0, PSQ, PSQ);
          tx.drawImage(c, 0, 0);
          sq[k] = tmp;
        } catch (e) { log("warn", "ui:slide-parts", e); }
      }
      WAAS.slides.draw(slideCanvas.getContext("2d"), sq, t, cuts, S.slideOpts.trans, PV.L, px);
      return true;
    }
    // The sound's loudness over the sticker (30 per second), for «On the beat».
    function beatCurve(L) {
      const o = soundPeaks();
      if (!o) return null;
      const n = Math.ceil(L * 30), out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / 30) * o.rate;
        if (x > o.len) break;
        const v = o.peaks[Math.min(o.peaks.length - 1, Math.floor(((o.start + x) / o.dur) * o.peaks.length))] / o.max;
        out[i] = v * v;
      }
      return out;
    }
    // The strip is rebuilt only when the photos or their order change.
    let stripKey = "";
    function renderStrip() {
      const v = S.visual;
      if (!v || v.kind !== "slides") { stripKey = ""; return; }
      const moving = slideList().map((x) => PARTS.active(x.parts));
      const key = v.slides.map((x) => x.url).join() + "|" + v.sel + "|" + G.busy + "|" + moving.join() + "|" + S.tab;
      if (key === stripKey) return;
      stripKey = key;
      const items = v.slides.map((x, i) => {
        const b = h("button", { class: "slth" + (i === v.sel ? " on" : ""), "aria-label": `Photo ${i + 1}`, disabled: G.busy }, h("img", { src: x.url, alt: "" }), h("span", { class: "no" }, String(i + 1)), moving[i] ? h("span", { class: "mv", title: T("Has moving parts") }, ic("wave")) : null);
        b.addEventListener("click", () => selectSlide(i));
        return b;
      });
      const add = h("button", { class: "slth add", title: T("Add photos"), "aria-label": T("Add photos"), disabled: G.busy || v.slides.length >= WAAS.slides.MAX }, ic("plus"));
      add.addEventListener("click", () => addInput.click());
      slideStrip.replaceChildren(...items, add);
      slideLabel.textContent = S.tab === "parts" ? T("Moving parts of photo {0} of {1}", v.sel + 1, v.slides.length) : T("Framing photo {0} of {1}", v.sel + 1, v.slides.length);
      slideLeft.disabled = G.busy || v.sel === 0;
      slideRight.disabled = G.busy || v.sel === v.slides.length - 1;
      slideDel.disabled = G.busy;
    }

    // Back to no picture (keeps the sound).
    function clearVisual() {
      stopAll();
      ceClose();
      S.visual = null; S.videoAudio = null;
      CUT.msg = "";
      if (S.gif) { S.gif.frames.forEach((f) => f.bmp.close()); S.gif = null; }
      picImg.style.display = "none"; vTrim.media.style.display = "none"; gifCanvas.style.display = "none"; slideCanvas.style.display = "none";
      matteCanvas.style.display = "none"; vTrim.media.style.visibility = "";
      picImg.style.visibility = "";
      S.fx = FX.normalize({});
      topInput.value = botInput.value = "";
      for (const el of [picImg, vTrim.media, gifCanvas, slideCanvas, warpCanvas, matteCanvas]) { el.style.transform = el.style.filter = el.style.opacity = ""; }
      warpCanvas.style.display = "none";
      S.parts = [];
      Object.assign(PT, { sel: -1, mode: null, drag: null, rec: null, srcKey: "", planKey: "", plan: null, overKey: "" });
      PT.ptrs.clear();
      vTrim.clear();
    }

    // o.own: the file is already ours (undo, library), no need to copy it. file = null removes the picture.
    async function setVisual(file, o = {}) {
      await run("picture", async () => {
        if (file) picInfo.textContent = T("Reading ") + file.name + "…";
        if (file && !o.own) try { file = await ownCopy(file); } catch (e) { picInfo.textContent = e.message; log("error", "ui:picture-copy", e); return; }
        clearVisual();
        if (!file) { picInfo.textContent = ""; return; }
        try {
          if (isVideoFile(file)) {
            const info = await WAAS.probeVideo(file);
            if (!info.width) throw new Error(T("This video has no picture"));
            S.visual = { kind: "video", file, info, matte: null };
            vTrim.load(file, { duration: info.duration, offset: info.offset });
            vTrim.media.style.display = "";
            let a = null;
            try { a = await WAAS.probeAudio(file); } catch (e) { log("info", "ui:video-without-audio", e); }
            S.videoAudio = a && a.peakMax > 0.0005 ? a : null;
            picInfo.textContent = `${file.name} · ${fmtT(info.duration)} · ${info.width}×${info.height}${S.videoAudio ? "" : " · no sound"}`;
          } else {
            const info = await WAAS.probeImage(file);
            let kind = "image", anim = null;
            if (info.animated) { anim = await WAAS.probeAnimation(file); kind = "gif"; }
            S.visual = { kind, file, info: anim || info, edge: null, matte: null, alpha: kind === "image" ? await FX.hasAlpha(file) : false };
            if (anim) {
              try {
                const g = await WAAS.gifPreviewFrames(file);
                S.gif = { ...g, idx: -1, draws: 0 };
                gifCanvas.width = g.width; gifCanvas.height = g.height;
                gifCanvas.style.display = "";
                PV.amb0 = performance.now();
              } catch (e) { log("warn", "ui:gif-preview", e); }
            }
            if (!S.gif) {
              const u = URL.createObjectURL(file);
              S.urls.push(u);
              picImg.src = u;
              picImg.style.display = "";
            }
            picInfo.textContent = `${file.name} · ${info.width}×${info.height}` + (anim ? ` · animated ${fmtT(anim.duration)}` : "");
          }
          S.crop = store.get("waas-framing", "ajustar") === "recortar" ? FILL() : FIT();
          S.tab = S.visual.kind === "video" ? "trim" : "crop";
          requestAnimationFrame(() => { applyCrop(); drawCap(); kick(); tilesSoon(); });
          // Sensible sound default for the new picture.
          // Keep a sound the user already chose; otherwise use the video's own sound when it has one.
          if (S.visual.kind === "video" && S.videoAudio && S.audioMode !== "file" && S.audioMode !== "mic") S.audioMode = "own";
          else if (S.audioMode === "own" || !S.audioMode) S.audioMode = "file";
          vTrim.setMuted(S.audioMode !== "own");
          log("info", "ui:picture", { kind: S.visual.kind, type: file.type, bytes: file.size, sound: !!S.videoAudio });
        } catch (e) {
          log("error", "ui:picture-error", e);
          picInfo.textContent = T("Could not read it: ") + e.message;
          S.visual = null;
        }
      });
    }

    // ---------------------------------------------------------------- cut-out, outline and shadow
    // S.visual.edge = { base, orig, outline, shadow }: base is the see-through picture (the cut-out, or the
    // picture itself when it already was see-through), orig the photo before the cut-out (or null).
    // S.visual.file is then base with the outline and shadow drawn in: everything else just uses that file.
    const curEdge = () => (S.visual && (S.visual.edge || S.visual.matte)) || { outline: "none", shadow: false };
    // The same settings give the same file (so undo, redo and «create» do not redo work).
    async function edgeFile(e) {
      if (e.outline === "none" && !e.shadow) return e.base;
      const key = fid(e.base) + "|" + e.outline + "|" + e.shadow;
      if (!CUT.cache.has(key)) CUT.cache.set(key, FX.renderEdge(e.base, e.outline, e.shadow, e.base.name.replace(/\.[^.]+$/, "") + ".png"));
      try { return await CUT.cache.get(key); } catch (x) { CUT.cache.delete(key); throw x; }
    }
    // Where a version of the photo sits in the photo it was made from: { ref: that file, r: its rect there (0..1) }.
    const UNIT = { x: 0, y: 0, w: 1, h: 1 };
    function picRect(v) {
      if (!v || v.kind !== "image") return null;
      const e = v.edge;
      if (!e) return { ref: v.file, r: UNIT };
      if (!(e.bw > 0 && e.bh > 0)) return null;
      const er = FX.edgeRect(e.bw, e.bh, e.outline, e.shadow);
      if (!e.orig) return { ref: e.base, r: er };
      if (!e.box) return null;
      const b = e.box;
      return { ref: e.orig, r: { x: b.x + er.x * b.w, y: b.y + er.y * b.h, w: er.w * b.w, h: er.h * b.h } };
    }
    // Moving parts stay on the same spot of the photo when its version changes (cut out, outline, back).
    function remapParts(list, da, db, ra, rb) {
      const ua = Math.min(1 / da.w, 1 / da.h), ub = Math.min(1 / db.w, 1 / db.h);
      const ax = { W1: da.w * ua, H1: da.h * ua }, bx = { W1: db.w * ub, H1: db.h * ub };
      const sx = (ra.w / rb.w) * (bx.W1 / ax.W1), sy = (ra.h / rb.h) * (bx.H1 / ax.H1), k = Math.sqrt(sx * sy);
      const pt = (x, y) => {
        const ix = 0.5 + (x - 0.5) / ax.W1, iy = 0.5 + (y - 0.5) / ax.H1;
        const jx = (ra.x + ix * ra.w - rb.x) / rb.w, jy = (ra.y + iy * ra.h - rb.y) / rb.h;
        return { x: 0.5 + (jx - 0.5) * bx.W1, y: 0.5 + (jy - 0.5) * bx.H1 };
      };
      return list.map((p) => {
        const c = pt(p.x, p.y), v = pt(p.px, p.py);
        return { ...p, x: c.x, y: c.y, px: v.x, py: v.y, rx: p.rx * k, ry: p.ry * k,
          strokes: p.strokes.map((s) => ({ ...s, x: s.x * sx, y: s.y * sy, r: s.r * k })),
          path: p.path ? p.path.map((q) => [q[0] * sx, q[1] * sy]) : null,
          pts: p.pts ? p.pts.map((q) => { const t = pt(q[0], q[1]); return [t.x, t.y, q[2]]; }) : null,
          joint: p.joint ? (({ x, y }) => [x, y])(pt(p.joint[0], p.joint[1])) : null };
      });
    }
    // Shows another version of the same photo, keeping effects, text and moving parts.
    async function swapStill(file, edge, frame) {
      const was = S.parts.length ? { pr: picRect(S.visual), d: srcDims() } : null;
      const info = await WAAS.probeImage(file);
      stopAll();
      const u = URL.createObjectURL(file);
      S.urls.push(u);
      await new Promise((res) => { const done = () => { picImg.removeEventListener("load", done); picImg.removeEventListener("error", done); res(); }; picImg.addEventListener("load", done); picImg.addEventListener("error", done); picImg.src = u; });
      S.visual = { kind: "image", file, info, edge, alpha: !!edge || (await FX.hasAlpha(file)) };
      if (was) {
        const now = picRect(S.visual), d = srcDims();
        if (was.pr && now && was.d && d && was.pr.ref === now.ref) S.parts = PARTS.normalize(remapParts(S.parts, was.d, d, was.pr.r, now.r));
        PT.planKey = ""; PT.overKey = "";
      }
      PT.srcKey = "";
      picImg.style.display = "";
      if (frame) S.crop = frame === "fill" ? FILL() : FIT();
      picInfo.textContent = `${file.name} · ${info.width}×${info.height}`;
      requestAnimationFrame(() => { applyCrop(); drawCap(); kick(); tilesSoon(); });
    }
    async function setEdge(patch) {
      const v = S.visual;
      if (v && v.matte) return setMatteEdge(patch);
      if (!v || v.kind !== "image" || G.busy) return;
      const e = { ...(v.edge || { base: v.file, orig: null, outline: "none", shadow: false, bw: v.info.width, bh: v.info.height }), ...patch };
      const plain = e.outline === "none" && !e.shadow && !e.orig;
      CUT.msg = "";
      await run("picture", async () => {
        try {
          await swapStill(await edgeFile(e), plain ? null : e, null);
          log("info", "ui:edge", { outline: e.outline, shadow: e.shadow });
        } catch (x) {
          CUT.msg = T("Could not draw it: ") + friendly(x);
          log("warn", "ui:edge", x);
        }
      });
    }
    // The photo as a JPEG for the app (upright, at most 1600 px: the sticker is 512).
    async function photoBase64(file) {
      const b = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(b.width, b.height));
      const c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(b, 0, 0, c.width, c.height);
      b.close();
      const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
      return String(url).slice(String(url).indexOf(",") + 1);
    }
    async function cutOut() {
      const v = S.visual;
      if (isMoving(v)) return cutOutMoving(false);
      if (!v || v.kind !== "image" || G.busy) return;
      noteNow();
      CUT.msg = ""; CUT.progress = ""; CUT.working = true;
      let ok = false;
      const t0 = performance.now();
      try {
        await run("picture", async () => {
          try {
            const src = v.edge && v.edge.orig ? v.edge.orig : v.file;
            const ans = JSON.parse(await netCall("cutout", await photoBase64(src), 300000, (t) => { CUT.progress = t; refresh(); }));
            const r = await fetch(ans.url);
            if (!r.ok) throw new Error("HTTP " + r.status);
            const cut = await FX.trimToSubject(await r.blob(), src.name.replace(/\.[^.]+$/, "") + " (cut out).png");
            const e = { base: cut.file, orig: src, box: cut.box, bw: cut.width, bh: cut.height, ...FX.EDGE_DEFAULT };
            await swapStill(await edgeFile(e), e, "fit");
            ok = true;
            log("info", "ui:cutout", { share: cut.share, ms: Math.round(performance.now() - t0) });
          } catch (x) {
            CUT.msg = T("Could not remove the background: ") + friendly(x);
            log("warn", "ui:cutout", x);
          }
        });
      } finally {
        CUT.working = false; CUT.progress = "";
        refresh();
      }
      if (ok) ptoast(T("Background removed"), true);
    }
    // GIFs and videos: a mask for every frame (of a video, the trimmed part), made on the phone in small
    // batches. The file itself stays as it is (a video keeps its sound and can be trimmed again); the
    // masks go on top whenever a frame is drawn, in the square and in the sticker.
    const fmtLeft = (sec) => (sec >= 90 ? Math.round(sec / 60) + " min" : Math.max(5, Math.round(sec / 5) * 5) + " s");
    const movingName = (v) => (v.kind === "gif" ? T("GIF") : T("video"));
    // What a video's trim still needs: [[from, to], …] in video time.
    const matteGaps = (v) => (v && v.kind === "video" && v.matte && vTrim.loaded ? WAAS.matte.gaps(v.matte.M, vTrim.start, vTrim.start + vTrim.len) : []);
    const gapSum = (g) => g.reduce((s, [p, q]) => s + q - p, 0);
    // About how many frames a cut-out takes (a GIF: all of them; a video: its trimmed part).
    const cutFrames = (v) => (v.kind === "gif" ? Math.ceil((v.info.frames || 0) / WAAS.matte.gifEvery(v.info.frames || 0, v.info.duration || 0))
      : WAAS.matte.timesFor(vTrim.start, vTrim.start + vTrim.len, WAAS.matte.fpsFor(vTrim.len)).length);
    // How long a frame took last time on this phone (ms), for an estimate before starting.
    const CUT_SPEED = "waas-cut-msframe";
    const cutGuess = (n) => { const ms = +store.get(CUT_SPEED, 0); return ms > 0 && n > 0 ? T(" About ") + fmtLeft((n * ms) / 1000) + "." : ""; };
    // Frames the subject: what was kept (in any frame) fills the square, with room for the outline.
    function subjectCrop(M) {
      const d = srcDims(), b = M.box;
      if (!d || !b) return FIT();
      const size = Math.max(b.w * d.w, b.h * d.h) * Math.min(1 / d.w, 1 / d.h);
      return { z: clamp(0.86 / Math.max(0.01, size), 0.2, 12), cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
    }
    // rest: only the parts of a new trim that have no masks yet.
    async function cutOutMoving(rest) {
      const v = S.visual, old = v && v.matte;
      if (!isMoving(v) || G.busy || !canCutMoving() || (rest && !(old && v.kind === "video"))) return;
      noteNow();
      CUT.msg = ""; CUT.progress = T("Getting the frames ready…"); CUT.working = true;
      let ok = false, stopped = false;
      const t0 = performance.now();
      try {
        await run("picture", async (signal) => {
          try {
            let times = null;
            if (v.kind === "video") {
              const a = vTrim.start, b = vTrim.start + vTrim.len;
              times = rest ? matteGaps(v).flatMap(([p, q]) => WAAS.matte.timesFor(p, q, Math.round(1 / (old.M.step || 0.1))))
                : WAAS.matte.timesFor(a, b, WAAS.matte.fpsFor(vTrim.len));
            }
            let M = await WAAS.matte.build({ file: v.file, kind: v.kind, times, signal,
              // The first time the app may download its background remover: it says so meanwhile.
              call: (json) => netCall("cutoutMasks", json, 300000, (t) => { CUT.progress = t; refresh(); }),
              onProgress: (done, total) => {
                const left = ((performance.now() - t0) / 1000 / done) * (total - done);
                CUT.progress = T("Frame {0} of {1}", done, total) + (done < total && done >= 4 && left > 4 ? T(" · about {0} left", fmtLeft(left)) : "") + "…";
                refresh();
              } });
            if (!rest && !M.box) throw new Error(T("Nothing in front was found in this {0}: it works best with a person, a pet or a thing that stands out", movingName(v)));
            const stats = M.stats;
            if (rest) M = WAAS.matte.merge(old.M, M);
            if (S.visual !== v) return;
            const file = await WAAS.matte.toFile(M, v.file.name.replace(/\.[^.]+$/, "") + " (cut out).matte");
            v.matte = { file, M, outline: old ? old.outline : FX.EDGE_DEFAULT.outline, shadow: old ? old.shadow : FX.EDGE_DEFAULT.shadow };
            if (!rest) S.crop = subjectCrop(M);
            showMatte();
            ok = true;
            const ms = Math.round(performance.now() - t0);
            if (stats && stats.frames >= 4) store.set(CUT_SPEED, Math.round(ms / stats.frames));
            log("info", "ui:cutout-moving", { kind: v.kind, frames: M.n, rest: !!rest, share: +M.share.toFixed(3), ms, stats: stats || undefined });
          } catch (x) {
            if (signal.aborted || (x && x.name === "AbortError")) { stopped = true; return; }
            CUT.msg = T("Could not remove the background: ") + friendly(x);
            log("warn", "ui:cutout-moving", x);
          }
        });
      } finally {
        CUT.working = false; CUT.progress = "";
        refresh();
      }
      if (ok) ptoast(rest ? T("The rest of the trim is cut out too") : T("Background removed"), true);
      else if (stopped) ptoast(T("Stopped: nothing was changed."));
    }
    cutStop.addEventListener("click", () => { if (CUT.working && G.abort) G.abort.abort(); });
    cutRest.addEventListener("click", () => cutOutMoving(true));
    trimCutRest.addEventListener("click", () => cutOutMoving(true));
    // Outline and shadow of a cut-out GIF or video: instant (drawn with each frame).
    function setMatteEdge(patch) {
      const v = S.visual;
      if (!v || !v.matte || G.busy) return;
      v.matte = { ...v.matte, ...patch };
      showMatte();
      log("info", "ui:edge", { outline: v.matte.outline, shadow: v.matte.shadow, kind: v.kind });
      refresh();
    }
    cutBtn.addEventListener("click", cutOut);
    origLink.addEventListener("click", async () => {
      const v = S.visual;
      if (v && v.matte && !G.busy) {
        CUT.msg = "";
        v.matte = null;
        S.crop = store.get("waas-framing", "ajustar") === "recortar" ? FILL() : FIT();
        showMatte();
        refresh();
        return;
      }
      if (!v || !v.edge || !v.edge.orig || G.busy) return;
      CUT.msg = "";
      await run("picture", () => swapStill(v.edge.orig, null, store.get("waas-framing", "ajustar") === "recortar" ? "fill" : "fit"));
    });
    // Cut out tab for a GIF or a video (and the Trim tab's word on parts not cut out yet).
    refreshers.add(() => {
      const v = S.visual;
      const gaps = matteGaps(v), gapS = gapSum(gaps), short = gapS > 0.05 && !CUT.working;
      trimCutNote.style.display = short ? "" : "none";
      cutRest.style.display = short ? "" : "none";
      if (short) {
        const txt = T("Cut out the rest ({0})", fmtT(gapS));
        trimCutNote.replaceChildren(T("{0} of this trim is not cut out yet: it would borrow the outline of a nearby moment.", fmtT(gapS)), h("br"), trimCutRest);
        lab(trimCutRest, "scissors", txt); lab(cutRest, "scissors", txt);
        trimCutRest.disabled = cutRest.disabled = G.busy;
      }
      if (!isMoving(v)) { cutStop.style.display = "none"; return; }
      const mt = v.matte, busy = G.busy, what = movingName(v);
      cutBtn.style.display = !mt && canCutMoving() ? "" : "none";
      cutBtn.disabled = busy;
      lab(cutBtn, CUT.working ? null : "scissors", CUT.working ? T("Removing the background…") : T("Remove the background"));
      cutStop.style.display = CUT.working ? "" : "none";
      edgeBox.style.display = mt ? "" : "none";
      origLink.style.display = mt ? "" : "none";
      lab(origLink, "reset", T("Back to the original {0}", what));
      origLink.disabled = busy;
      const ce = curEdge();
      for (const x of outlineBtns) { x.b.classList.toggle("on", ce.outline === x.id); x.b.disabled = busy; }
      shadowBtn.classList.toggle("on", !!ce.shadow);
      shadowBtn.disabled = busy;
      const n = cutFrames(v);
      cutNote.textContent = CUT.working ? CUT.progress || T("Getting the frames ready…")
        : CUT.msg || (!mt ? T("Keeps the person, pet or thing in front in every frame and makes the rest see-through. It runs on your phone: nothing is uploaded.") +
            (v.kind === "video" ? T(" Trim first: only the trimmed part is done ({0} frames).", n) : T(" {0} frames.", n)) + (cutGuess(n) || (n > 30 ? T(" This can take a minute or two.") : ""))
          : T("Outline and shadow follow the shape in every frame. Pinch the square to frame it."));
      cutNote.classList.toggle("err", !!CUT.msg && !CUT.working);
    });
    refreshers.add(() => {
      const v = S.visual;
      if (!v || v.kind !== "image") return;
      const e = v.edge, isCut = !!(e && e.orig), clear = !!(v.alpha || e), busy = G.busy;
      cutBtn.style.display = !clear && canCut() ? "" : "none";
      cutBtn.disabled = busy;
      lab(cutBtn, CUT.working ? null : "scissors", CUT.working ? T("Removing the background…") : T("Remove the background"));
      edgeBox.style.display = clear ? "" : "none";
      origLink.style.display = isCut ? "" : "none";
      lab(origLink, "reset", T("Back to the original photo"));
      origLink.disabled = busy;
      const ce = curEdge();
      for (const x of outlineBtns) { x.b.classList.toggle("on", ce.outline === x.id); x.b.disabled = busy; }
      shadowBtn.classList.toggle("on", !!ce.shadow);
      shadowBtn.disabled = busy;
      cutNote.textContent = CUT.working ? CUT.progress || T("This takes a few seconds…")
        : CUT.msg || (!clear ? T("Keeps the person, pet or thing in front and makes the rest see-through. It runs on your phone: the photo is not uploaded.")
          : isCut ? T("Outline and shadow follow the shape. Pinch the square to frame it.")
            : T("This picture already has a see-through background: give it an outline or a shadow."));
      cutNote.classList.toggle("err", !!CUT.msg && !CUT.working);
    });

    // ---------------------------------------------------------------- moving parts (photos)
    // S.parts: moving parts in fit units (see parts.js). While the Parts tab is open the square edits them:
    // drag an oval to move it, its two white dots to size and turn it, the arrow for direction and amount,
    // the yellow dot for the pivot; pinch on a part to resize and turn it, elsewhere to zoom the view. The preview plays the picture bent by the parts.
    // Zoom while editing parts, for precision: it changes only what the square shows, never the sticker's
    // framing (S.crop). PT.vz = { k, cx, cy }: k times closer, with picture point (cx, cy) in the middle,
    // kept inside the framed square.
    function vCrop() {
      const d = srcDims(), v = PT.vz;
      if (!v || !d || !editingParts()) return S.crop;
      const u = Math.min(1 / d.w, 1 / d.h), z = S.crop.z, m = 1 - 1 / v.k;
      const hx = (0.5 / (d.w * u * z)) * m, hy = (0.5 / (d.h * u * z)) * m;
      return { z: z * v.k, cx: clamp(v.cx, S.crop.cx - hx, S.crop.cx + hx), cy: clamp(v.cy, S.crop.cy - hy, S.crop.cy + hy) };
    }
    const VZ_MAX = 8;
    // Zooms the view to crop c (as from transformTo); near 1× it snaps back to the whole square.
    function setViewCrop(c) {
      const k = clamp(c.z / S.crop.z, 1, VZ_MAX);
      if (k < 1.04) PT.vz = null;
      else { PT.vz = { k, cx: c.cx, cy: c.cy }; const v = vCrop(); PT.vz.cx = v.cx; PT.vz.cy = v.cy; }
      applyCrop();
      partHints();
    }
    function zoomOut() { if (!PT.vz) return; PT.vz = null; applyCrop(); partHints(); }
    const pView = () => PARTS.view(vCrop(), srcDims());
    const HIT = 24; // px: how close a finger must be to a handle
    // The arrow's length (in part radii) for an amount, and back: up to 100% as before, then slower to 500%.
    const arrowLen = (a) => 0.5 + 1.5 * Math.min(1, a) + 0.6 * Math.max(0, a - 1);
    const amtOfArrow = (L) => clamp(L <= 2 ? (L - 0.5) / 1.5 : 1 + (L - 2) / 0.6, 0, PARTS.AMT_MAX);
    // A part in square pixels, plus its handles.
    function partGeo(p, B) {
      const V = pView(), z = V.z, c = V.toSq(p.x, p.y), pv = V.toSq(p.px, p.py);
      const cx = c.x * B, cy = c.y * B, rx = p.rx * z * B, ry = p.ry * z * B, R = Math.sqrt(rx * ry);
      const ca = Math.cos(p.a), sa = Math.sin(p.a), m = PARTS.motionOf(p.motion);
      const len = R * arrowLen(p.amt);
      const tip = m.arrow ? { x: cx + Math.cos(p.dir) * len, y: cy + Math.sin(p.dir) * len } : null;
      const pivot = m.pivot ? { x: pv.x * B, y: pv.y * B } : null;
      // The height dot goes on whichever end (top or bottom) is further from the pivot and the arrow.
      const ends = [{ x: cx + sa * ry, y: cy - ca * ry }, { x: cx - sa * ry, y: cy + ca * ry }];
      const room = (q) => Math.min(...[tip, pivot].filter(Boolean).map((o) => dist(o, q)), 1e9);
      const hdot = room(ends[1]) > room(ends[0]) + 1 ? ends[1] : ends[0];
      // A smart shape is sized and turned by pinching: no oval dots.
      return { cx, cy, rx, ry, R, a: p.a, m, mask: p.mask, wdot: p.mask ? null : { x: cx + ca * rx, y: cy + sa * rx }, hdot: p.mask ? null : hdot, tip, pivot };
    }
    const inOval = (g, pt, extra = 0) => PARTS.covers({ x: g.cx, y: g.cy, rx: g.rx, ry: g.ry, a: g.a, mask: g.mask }, pt.x, pt.y, extra);
    function hitPart(pt) {
      const B = cropBox.clientWidth, p = selPart();
      if (p) {
        const g = partGeo(p, B);
        for (const [kind, q] of [["pivot", g.pivot], ["tip", g.tip], ["wdot", g.wdot], ["hdot", g.hdot]]) if (q && dist(pt, q) <= HIT) return { i: PT.sel, kind };
        if (inOval(g, pt, 8)) return { i: PT.sel, kind: "move" };
      }
      for (let i = S.parts.length - 1; i >= 0; i--) if (i !== PT.sel && inOval(partGeo(S.parts[i], B), pt, 8)) return { i, kind: "move" };
      return null;
    }
    // Pivot of a part whose pivot you haven't placed: the joint for Swing, the base for Stretch and Wave.
    function fixPivot(p) {
      if (p.pivotSet) return;
      const m = p.motion;
      // A smart shape knows where it is attached (wrist, shoulder, neck): that is the joint.
      if (p.joint && (m === "swing" || m === "stretch" || m === "wave")) { p.px = p.joint[0]; p.py = p.joint[1]; }
      else if (m === "swing") { p.px = p.x + Math.sin(p.a) * p.ry; p.py = p.y - Math.cos(p.a) * p.ry; }
      else if (m === "stretch" || m === "wave") {
        const c = Math.cos(p.dir - p.a), s = Math.sin(p.dir - p.a), half = Math.sqrt((p.rx * c) ** 2 + (p.ry * s) ** 2);
        p.px = p.x - Math.cos(p.dir) * half; p.py = p.y - Math.sin(p.dir) * half;
      } else { p.px = p.x; p.py = p.y; }
    }
    // Sound input for the parts: the sticker's own rendered sound once ready (exact), else the raw waveform.
    // src: the whole photo ({ key, img }), for cut-out parts (the gap behind them is filled in from it).
    function partsInput(L, list = S.parts, crop = S.crop, dims = srcDims(), src = photoSrc()) {
      const exact = !!(SND.pcm && SND.env && SND.key === S.sndKey);
      const e = dims ? fillEntry(src, list, dims) : null;
      if (e && !e.good) wantFill(e);
      return { list: PARTS.toSquare(list, crop, dims), curve: exact ? SND.env : beatCurve(L), hits: S.layers.map((x) => x.at),
        ck: exact ? "s" + SND.key : "p" + (soundPeaks() ? peakCache.key : ""),
        fill: e && e.good ? { img: e.good.img, key: e.good.key, tf: PARTS.fillTf(e.good, crop, dims) } : null };
    }
    // ---- cut-out parts: the photo with the gaps behind them filled in from what is around them (PARTS.fill).
    // It takes a moment, so it is made in the background once the shape stops changing (the preview uses a
    // quick smooth fill meanwhile), kept for the photo and shapes, and the sticker uses the very same one.
    const FILLS = { map: new Map(), job: null, timer: 0, want: null };
    const photoSrc = () => (picImg.complete && picImg.naturalWidth ? { key: picImg.src, img: picImg } : null);
    function fillEntry(src, list, dims) {
      const hk = src && src.img ? PARTS.holeKey(list) : "";
      if (!hk) return null;
      const key = src.key + "|" + hk;
      let e = FILLS.map.get(key);
      if (!e) {
        e = { key, src: src.key, img: src.img, rect: PARTS.view(null, dims).pic, list: JSON.parse(JSON.stringify(list.filter(PARTS.isCut))), good: null, pct: 0, failed: false };
        FILLS.map.set(key, e);
        for (const k of FILLS.map.keys()) {
          if (FILLS.map.size <= 6) break;
          if (!FILLS.job || FILLS.job.e.key !== k) FILLS.map.delete(k);
        }
      }
      return e;
    }
    // Starts filling in soon, once the shape stops changing. A newer shape of the same photo replaces the one
    // being filled in; another photo (a slideshow) waits its turn.
    function wantFill(e) {
      if (e.good || e.failed || FILLS.want === e || (FILLS.job && FILLS.job.e === e)) return;
      FILLS.want = e;
      clearTimeout(FILLS.timer);
      FILLS.timer = setTimeout(nextFill, 400);
    }
    function nextFill() {
      const e = FILLS.want;
      if (!e || e.good || e.failed) { FILLS.want = null; return; }
      if (FILLS.job && FILLS.job.e.src !== e.src) return;
      runFill(e);
    }
    function runFill(e) {
      if (e.good) return Promise.resolve(e.good);
      if (FILLS.job && FILLS.job.e === e) return FILLS.job.p;
      if (FILLS.want === e) { FILLS.want = null; clearTimeout(FILLS.timer); }
      // The photo on the square changed since (another photo, or another version of it): not this one.
      if (e.img === picImg && picImg.src !== e.src) { FILLS.map.delete(e.key); return Promise.resolve(null); }
      if (FILLS.job) FILLS.job.ac.abort();
      const job = { e, ac: new AbortController(), p: null };
      FILLS.job = job;
      e.pct = 0;
      const t0 = performance.now();
      job.p = PARTS.fill(e.img, e.rect, e.list, { signal: job.ac.signal, onProgress: (f) => { e.pct = f; partCutNote(); } }).then((F) => {
        e.good = F;
        log("info", "ui:part-fill", { ms: Math.round(performance.now() - t0), ...F.stats });
        return F;
      }, (err) => {
        if (err && err.name === "AbortError") return null;
        e.failed = true;
        log("warn", "ui:part-fill", err);
        return null;
      }).finally(() => {
        if (FILLS.job === job) FILLS.job = null;
        PT.planKey = "";
        if (FILLS.want) { clearTimeout(FILLS.timer); FILLS.timer = setTimeout(nextFill, 50); }
        refresh(); renderPreview(); kick();
      });
      return job.p;
    }
    // The photo's (or each slide's) cut-out parts, filled in: waits for them, saying how far it got (for the sticker).
    async function fillsReady(items, signal, onPct) {
      const es = items.map((x) => (x.dims ? fillEntry(x.src, x.list, x.dims) : null)).filter((e) => e && !e.good && !e.failed);
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        const p = runFill(e);
        const tick = setInterval(() => onPct((i + e.pct) / es.length), 150);
        try {
          await new Promise((res, rej) => {
            p.then(res);
            if (signal) signal.addEventListener("abort", () => rej(new DOMException("Stopped", "AbortError")), { once: true });
          });
        } finally { clearInterval(tick); }
      }
    }
    function curPlan() {
      const L = PV.L, inp = partsInput(L, S.parts, vCrop());
      const key = JSON.stringify(inp.list) + "|" + L.toFixed(3) + "|" + inp.ck + "|" + inp.hits.join() + "|" + (inp.fill ? inp.fill.key : "");
      if (key !== PT.planKey) { PT.plan = PARTS.plan(inp.list, L, inp); PT.planKey = key; }
      return PT.plan;
    }
    // The preview: the framed picture as a square, bent on the GPU into the warp canvas.
    function drawWarp(t) {
      const B = cropBox.clientWidth, d = srcDims();
      if (!B || !d || !picImg.complete || !picImg.naturalWidth) return false;
      const px = Math.min(720, Math.round(B * Math.min(2, window.devicePixelRatio || 1)));
      const c = vCrop(), key = picImg.src + "|" + px + "|" + c.z.toFixed(4) + "," + c.cx.toFixed(4) + "," + c.cy.toFixed(4);
      if (PT.srcKey !== key) {
        if (!PT.src || PT.src.width !== px) PT.src = new OffscreenCanvas(px, px);
        const ctx = PT.src.getContext("2d"), k = Math.min(px / d.w, px / d.h) * c.z, w = d.w * k, hh = d.h * k;
        ctx.clearRect(0, 0, px, px);
        ctx.drawImage(picImg, px / 2 - c.cx * w, px / 2 - c.cy * hh, w, hh);
        PT.srcKey = key;
      }
      // The phone dropped the preview's GPU context (it keeps only a few): draw on a new canvas.
      if (PT.rd && PT.rd.lost()) {
        const c = h("canvas", { class: "slc", style: warpCanvas.getAttribute("style") || "" });
        warpCanvas.replaceWith(c);
        warpCanvas = c;
        PT.rd = null;
        log("info", "ui:parts-new-canvas", {});
      }
      if (warpCanvas.width !== px) { warpCanvas.width = px; warpCanvas.height = px; }
      if (!PT.rd) PT.rd = PARTS.renderer(warpCanvas);
      try {
        const P = curPlan();
        if (!PT.rd.draw(PT.src, PT.srcKey, P, PARTS.stateAt(P, t))) return false;
      } catch (e) { log("warn", "ui:parts-draw", e); return false; }
      return true;
    }
    // The ovals, arrow and pivot over the square (only while the Parts tab is open).
    const wTint = new WeakMap();
    function drawParts() {
      const B = cropBox.clientWidth;
      const on = editingParts() && B > 0;
      const playing = PV.playing;
      const sh = PT.mode === "shape" ? PT.shape : null;
      const vc = vCrop();
      const key = on ? JSON.stringify(S.parts) + [PT.sel, PT.mode, playing, B, vc.z, vc.cx, vc.cy, PT.brushAt && PT.brushAt.x, PT.brushAt && PT.brushAt.y, !!PT.rec].join()
        + (sh ? JSON.stringify(sh.pts) + sh.running + sh.idx : "") : "off";
      if (key === PT.overKey) return;
      PT.overKey = key;
      partCanvas.style.display = on ? "" : "none";
      if (!on) return;
      const k = Math.min(3, (window.devicePixelRatio || 1) * (parseFloat(host.style.zoom) || 1)), px = Math.round(B * k);
      if (partCanvas.width !== px) { partCanvas.width = px; partCanvas.height = px; }
      const ctx = partCanvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const sq = PARTS.toSquare(S.parts, vc, srcDims());
      const ring = (g, dash, wdt) => {
        ctx.beginPath();
        if (g.mask) {
          // The smart shape's outline, carried by the part's frame.
          const c = Math.cos(g.a), s2 = Math.sin(g.a), X = (q) => g.cx + q[0] * g.rx * c - q[1] * g.ry * s2, Y = (q) => g.cy + q[0] * g.rx * s2 + q[1] * g.ry * c;
          for (const [a, b] of PARTS.outline(g.mask)) { ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); }
        } else ctx.ellipse(g.cx, g.cy, Math.max(1, g.rx), Math.max(1, g.ry), g.a, 0, 2 * Math.PI);
        ctx.setLineDash([]); ctx.lineWidth = wdt + 2; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.stroke();
        ctx.setLineDash(dash); ctx.lineWidth = wdt; ctx.strokeStyle = "#fff"; ctx.stroke();
        ctx.setLineDash([]);
      };
      const dot = (q, r, fill) => {
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 2 * Math.PI);
        ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.stroke();
      };
      S.parts.forEach((p, i) => {
        const g = partGeo(p, B), sel = i === PT.sel;
        if (sel && sh && p.mask) {
          // Choosing the shape: show it plainly (the soft edge comes back with ✓ Done).
          ctx.save(); ctx.translate(g.cx, g.cy); ctx.rotate(g.a);
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(maskTint(p.mask), -g.rx, -g.ry, 2 * g.rx, 2 * g.ry);
          ctx.restore();
        } else if (sel && !playing) {
          // How much each spot moves with the part: the soft edge and the brush strokes show here
          // (a cut-out: exactly the piece that is cut out).
          const w = PARTS.isCut(sq[i]) ? PARTS.cutMaps(sq[i], { w: 256, h: 256, x0: 0, y0: 0, sx: 1 / 256, sy: 1 / 256 }).a : PARTS.weightMap(sq[i]);
          let c = wTint.get(w);
          if (!c) {
            const n = Math.round(Math.sqrt(w.length));
            c = new OffscreenCanvas(n, n);
            const id = new ImageData(n, n);
            for (let q = 0; q < n * n; q++) { id.data[q * 4] = 0; id.data[q * 4 + 1] = 200; id.data[q * 4 + 2] = 160; id.data[q * 4 + 3] = Math.round(w[q] * 0.42); }
            c.getContext("2d").putImageData(id, 0, 0);
            wTint.set(w, c);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(c, 0, 0, B, B);
        }
        ring(g, sel ? [] : [5, 4], sel ? 2 : 1.5);
        if (!sel) {
          ctx.font = "600 12px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          dot({ x: g.cx, y: g.cy }, 9, "rgba(0,0,0,.55)");
          ctx.fillStyle = "#fff"; ctx.fillText(String(i + 1), g.cx, g.cy + 0.5);
          return;
        }
        if (PT.mode === "paint" || PT.mode === "erase" || sh) return;
        if (g.tip) {
          const ang = Math.atan2(g.tip.y - g.cy, g.tip.x - g.cx);
          for (const [wd, col] of [[5, "rgba(0,0,0,.45)"], [2.5, "#fff"]]) {
            ctx.beginPath(); ctx.moveTo(g.cx, g.cy); ctx.lineTo(g.tip.x, g.tip.y);
            ctx.lineWidth = wd; ctx.strokeStyle = col; ctx.lineCap = "round"; ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(g.tip.x + Math.cos(ang) * 4, g.tip.y + Math.sin(ang) * 4);
          ctx.lineTo(g.tip.x + Math.cos(ang + 2.5) * 13, g.tip.y + Math.sin(ang + 2.5) * 13);
          ctx.lineTo(g.tip.x + Math.cos(ang - 2.5) * 13, g.tip.y + Math.sin(ang - 2.5) * 13);
          ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.stroke();
        }
        if (g.wdot) dot(g.wdot, 7, "#fff");
        if (g.hdot) dot(g.hdot, 7, "#fff");
        if (g.pivot) { dot(g.pivot, 8, "#ffc233"); dot(g.pivot, 2.5, "#000"); }
      });
      if (sh) {
        // The taps: ＋ what is in, − what was taken out.
        const V = pView();
        ctx.font = "700 13px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for (const q of sh.pts) {
          const t = V.toSq(q[0], q[1]), at = { x: t.x * B, y: t.y * B };
          dot(at, 9, q[2] ? "#25d366" : "#ff5c5c");
          ctx.fillStyle = "#fff"; ctx.fillText(q[2] ? "+" : "−", at.x, at.y + 0.5);
        }
        if (sh.running) {
          const q = sh.pts[sh.pts.length - 1], t = V.toSq(q[0], q[1]);
          ctx.beginPath(); ctx.arc(t.x * B, t.y * B, 16, 0, 2 * Math.PI);
          ctx.setLineDash([4, 5]); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.setLineDash([]);
        }
      }
      if ((PT.mode === "paint" || PT.mode === "erase") && PT.brushAt) {
        const r = 0.05 * B;
        ctx.beginPath(); ctx.arc(PT.brushAt.x, PT.brushAt.y, r, 0, 2 * Math.PI);
        ctx.lineWidth = 2; ctx.strokeStyle = PT.mode === "paint" ? "#fff" : "#ff6b6b"; ctx.stroke();
      }
    }
    // A smart shape as a see-through tint (n×n, drawn stretched over the part's frame).
    const tintCache = new Map();
    function maskTint(m) {
      const k = m.n + ":" + m.d;
      let c = tintCache.get(k);
      if (c) return c;
      const n = m.n, b = PARTS.maskBits(m) || new Uint8Array(n * n), id = new ImageData(n, n);
      for (let q = 0; q < n * n; q++) { id.data[q * 4] = 37; id.data[q * 4 + 1] = 211; id.data[q * 4 + 2] = 102; id.data[q * 4 + 3] = b[q] ? 115 : 0; }
      c = new OffscreenCanvas(n, n);
      c.getContext("2d").putImageData(id, 0, 0);
      if (tintCache.size > 12) tintCache.delete(tintCache.keys().next().value);
      tintCache.set(k, c);
      return c;
    }
    function partsChanged() {
      PT.overKey = "";
      drawParts();
      renderPreview();
      kick();
      softRefresh();
    }
    function addPartAt(pt, plain) {
      if (S.parts.length >= PARTS.MAX) { ptoast(T("Up to {0} moving parts.", PARTS.MAX)); PT.mode = null; refresh(); return; }
      if (!plain && smartOn()) { smartAdd(pt); return; }
      const B = cropBox.clientWidth, V = pView(), f = V.toFit(pt.x / B, pt.y / B);
      const p = PARTS.make(f.x, f.y, 0.12 / V.z);
      p.amt = 1;
      S.parts.push(p);
      PT.sel = S.parts.length - 1;
      PT.mode = null;
      log("info", "ui:part-add", { n: S.parts.length });
      partsChanged();
      refresh();
      if (!PV.playing && !PV.starting) startPreview();
    }
    function setPart(patch, show) {
      const p = selPart();
      if (!p) return;
      if ("motion" in patch && patch.motion !== p.motion && !p.dirSet) {
        // A natural first direction: hop up, stretch down (a jaw), the rest sideways.
        patch.dir = patch.motion === "bounce" ? -Math.PI / 2 : patch.motion === "stretch" ? Math.PI / 2 : 0;
        // Away from the joint: a stretching neck goes up, a waving tail goes out.
        if (p.joint && (patch.motion === "stretch" || patch.motion === "wave") && Math.hypot(p.x - p.joint[0], p.y - p.joint[1]) > 0.01)
          patch.dir = Math.atan2(p.y - p.joint[1], p.x - p.joint[0]);
      }
      Object.assign(p, patch);
      fixPivot(p);
      if ("motion" in patch || "when" in patch) log("info", "ui:part", { motion: p.motion, when: p.when });
      if ("cut" in patch) log("info", "ui:part-cut", { cut: p.cut, smart: !!p.mask, strokes: p.strokes.length });
      partsChanged();
      refresh();
      if (show && !PV.playing && !PV.starting) startPreview();
    }
    // ---- gestures on the square
    function partsDown(ev) {
      const pt = localPt(ev);
      try { cropBox.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      ev.preventDefault();
      PT.ptrs.set(ev.pointerId, pt);
      const p = selPart();
      if (PT.ptrs.size === 2 && !PT.rec) {
        const [a, b] = [...PT.ptrs.values()];
        // Pinching a part (the first finger on it) resizes and turns it; pinching anywhere else zooms the view.
        if (p && PT.mode !== "shape" && PT.drag && PT.drag.kind === "move") {
          PT.drag = { kind: "pinch", base: { ...p }, d0: Math.max(10, dist(a, b)), a0: Math.atan2(b.y - a.y, b.x - a.x), c0: centroid([a, b]) };
          return;
        }
        if (!PT.drag || ["place", "shape", "pan", "brush"].includes(PT.drag.kind)) {
          // A brush dab from the first finger isn't wanted: take it back.
          if (PT.drag && PT.drag.kind === "brush" && p && PT.drag.n0 != null) { p.strokes.length = PT.drag.n0; PT.lastBrush = null; partsChanged(); }
          PT.drag = { kind: "view", vc: vCrop(), d0: Math.max(10, dist(a, b)), c0: centroid([a, b]) };
          return;
        }
      }
      if (PT.ptrs.size > 1) return;
      if (PT.mode === "shape") { PT.drag = { kind: "shape", start: pt }; return; }
      if (PT.mode === "place" || !S.parts.length) { PT.drag = { kind: "place", start: pt }; return; }
      if (PT.mode === "paint" || PT.mode === "erase") { if (p) { PT.drag = { kind: "brush", n0: p.strokes.length }; brushAt(pt); } return; }
      if (PT.mode === "act") { startAct(pt); return; }
      const hit = hitPart(pt);
      // Zoomed in, dragging the picture (off the parts) looks around.
      if (!hit) { PT.drag = PT.vz ? { kind: "pan", vc: vCrop(), start: pt } : null; return; }
      if (hit.i !== PT.sel) { PT.sel = hit.i; refresh(); }
      PT.drag = { kind: hit.kind, start: pt, base: { ...S.parts[hit.i] } };
      partsChanged();
    }
    function partsMove(ev) {
      const pt = localPt(ev);
      if (PT.ptrs.has(ev.pointerId)) PT.ptrs.set(ev.pointerId, pt);
      const d = PT.ptrs.has(ev.pointerId) ? PT.drag : null, p = selPart();
      if (PT.mode === "paint" || PT.mode === "erase") { PT.brushAt = pt; if (!d) drawParts(); }
      // Zoomed in, a drag that was going to be a tap (add a part, smart taps) looks around instead.
      if (d && (d.kind === "place" || d.kind === "shape") && PT.vz && dist(pt, d.start) > 12) PT.drag = { kind: "pan", vc: vCrop(), start: d.start };
      const v = PT.drag;
      if (v && (v.kind === "view" || v.kind === "pan") && PT.ptrs.has(ev.pointerId)) {
        const pts = [...PT.ptrs.values()];
        if (v.kind === "view" && pts.length < 2) return;
        const c = v.kind === "view" ? centroid(pts) : pt;
        setViewCrop(transformTo(v.vc, v.kind === "view" ? v.c0 : v.start, c, v.vc.z * (v.kind === "view" ? dist(pts[0], pts[1]) / v.d0 : 1)));
        return;
      }
      if (!d || !p) return;
      const B = cropBox.clientWidth, V = pView(), z = V.z;
      if (d.kind === "brush") { brushAt(pt); return; }
      if (d.kind === "act") { PT.rec.pt = pt; recSample(); return; }
      if (d.kind === "place") return;
      if (d.kind === "pinch") {
        const pts = [...PT.ptrs.values()];
        if (pts.length < 2) return;
        const r = clamp(dist(pts[0], pts[1]) / d.d0, 0.2, 6), da = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) - d.a0, c = centroid(pts);
        const mx = (c.x - d.c0.x) / B / z, my = (c.y - d.c0.y) / B / z;
        Object.assign(p, { rx: clamp(d.base.rx * r, 0.02 / z, 1.5), ry: clamp(d.base.ry * r, 0.02 / z, 1.5), a: d.base.a + da, x: d.base.x + mx, y: d.base.y + my,
          px: d.base.px + mx, py: d.base.py + my, strokes: d.base.strokes.map((s) => ({ ...s, x: s.x * r, y: s.y * r, r: s.r * r })) });
        fixPivot(p);
        partsChanged();
        return;
      }
      const g = partGeo(d.base, B);
      if (d.kind === "move") {
        const mx = (pt.x - d.start.x) / B / z, my = (pt.y - d.start.y) / B / z;
        Object.assign(p, { x: d.base.x + mx, y: d.base.y + my, px: d.base.px + mx, py: d.base.py + my });
      } else if (d.kind === "wdot") {
        const vx = pt.x - g.cx, vy = pt.y - g.cy;
        Object.assign(p, { rx: Math.max(0.02 * B, Math.hypot(vx, vy)) / B / z, a: Math.atan2(vy, vx) });
      } else if (d.kind === "hdot") {
        p.ry = Math.max(0.02 * B, Math.hypot(pt.x - g.cx, pt.y - g.cy)) / B / z;
      } else if (d.kind === "tip") {
        const vx = pt.x - g.cx, vy = pt.y - g.cy, len = Math.hypot(vx, vy);
        Object.assign(p, { dir: Math.atan2(vy, vx), amt: Math.round(amtOfArrow(len / g.R) * 20) / 20, dirSet: true });
      } else if (d.kind === "pivot") {
        const f = V.toFit(pt.x / B, pt.y / B);
        Object.assign(p, { px: f.x, py: f.y, pivotSet: true });
      }
      fixPivot(p);
      partsChanged();
    }
    function partsUp(ev) {
      PT.ptrs.delete(ev.pointerId);
      const d = PT.drag;
      if (d && d.kind === "act") { stopAct(); PT.drag = null; return; }
      if (PT.ptrs.size) { if (d && (d.kind === "pinch" || d.kind === "view")) PT.drag = null; return; }
      PT.drag = null;
      PT.lastBrush = null;
      if (d && d.kind === "place" && ev.type === "pointerup") addPartAt(d.start);
      if (d && d.kind === "shape" && ev.type === "pointerup" && dist(d.start, localPt(ev)) < 20) shapeTap(d.start);
      refresh();
    }
    function partsWheel(ev) {
      const p = selPart(), pt = localPt(ev), r = Math.exp(-ev.deltaY * 0.0015);
      // Over the chosen part the wheel sizes it; elsewhere it zooms the view.
      if (!p || !inOval(partGeo(p, cropBox.clientWidth), pt, 8)) { const c = vCrop(); setViewCrop(transformTo(c, pt, pt, c.z * r)); return; }
      const z = pView().z;
      Object.assign(p, { rx: clamp(p.rx * r, 0.02 / z, 1.5), ry: clamp(p.ry * r, 0.02 / z, 1.5) });
      fixPivot(p);
      partsChanged();
    }
    // ---- brush: paint more of the picture into the part, or take some out
    function brushAt(pt) {
      const p = selPart();
      if (!p) return;
      PT.brushAt = pt;
      const B = cropBox.clientWidth, V = pView(), f = V.toFit(pt.x / B, pt.y / B), r = 0.05 / V.z;
      if (PT.lastBrush && Math.hypot(f.x - PT.lastBrush.x, f.y - PT.lastBrush.y) < 0.35 * r) { drawParts(); return; }
      if (p.strokes.length >= 600) { if (!PT.fullWarned) { PT.fullWarned = true; ptoast(T("That's as much painting as a part can hold.")); } return; }
      PT.lastBrush = f;
      p.strokes.push({ x: f.x - p.x, y: f.y - p.y, r, add: PT.mode === "paint" });
      partsChanged();
    }
    // ---- act it out: while the preview plays, the part follows your finger, and that becomes its motion
    function startAct(pt) {
      const hit = hitPart(pt);
      if (hit && hit.i !== PT.sel) PT.sel = hit.i;
      const p = selPart();
      if (!p) return;
      if (!PV.playing) { if (!PV.starting) startPreview(); return; }
      const N = Math.max(1, Math.ceil(PV.L * PARTS.PATH_FPS));
      PT.rec = { start: pt, pt, buf: new Array(N).fill(null), last: -1, N, L: PV.L };
      p.motion = "acted"; p.pathL = PV.L; p.path = Array.from({ length: N }, () => [0, 0]);
      PT.drag = { kind: "act" };
      recSample();
      const tick = () => { if (!PT.rec) return; recSample(); PT.recRaf = requestAnimationFrame(tick); };
      PT.recRaf = requestAnimationFrame(tick);
      refresh();
    }
    function recSample() {
      const R = PT.rec, p = selPart();
      if (!R || !p || !PV.playing) return;
      const B = cropBox.clientWidth, z = pView().z;
      const v = [Math.round(((R.pt.x - R.start.x) / B / z) * 10000) / 10000, Math.round(((R.pt.y - R.start.y) / B / z) * 10000) / 10000];
      const i = Math.min(R.N - 1, Math.floor((clock() % PV.L) * PARTS.PATH_FPS));
      // Fill the frames since the last sample (the clock may have jumped a few).
      if (R.last >= 0 && R.last !== i) for (let j = (R.last + 1) % R.N, n = 0; j !== i && n < R.N; j = (j + 1) % R.N, n++) R.buf[j] = v;
      R.buf[i] = v;
      R.last = i;
      p.path[i] = v;
      partsChanged();
    }
    function stopAct() {
      const R = PT.rec, p = selPart();
      cancelAnimationFrame(PT.recRaf);
      PT.rec = null;
      if (!R || !p) return;
      // Frames you didn't act ease back to rest, so the loop has no jump.
      const N = R.N, out = new Array(N), EASE = 8;
      const known = R.buf.map((x) => !!x);
      if (!known.some(Boolean)) { p.motion = "jiggle"; p.path = null; partsChanged(); refresh(); return; }
      for (let i = 0; i < N; i++) {
        if (known[i]) { out[i] = R.buf[i]; continue; }
        let a = 1; while (a < N && !known[(i - a + N) % N]) a++;
        let b = 1; while (b < N && !known[(i + b) % N]) b++;
        const pa = R.buf[(i - a + N) % N], pb = R.buf[(i + b) % N];
        const ka = Math.max(0, 1 - a / EASE), kb = Math.max(0, 1 - b / EASE);
        const sa = 1 - (1 - ka) * (1 - ka), sb = 1 - (1 - kb) * (1 - kb);
        out[i] = [Math.round((pa[0] * sa + pb[0] * sb) / Math.max(1, sa + sb > 1 ? sa + sb : 1) * 10000) / 10000,
          Math.round((pa[1] * sa + pb[1] * sb) / Math.max(1, sa + sb > 1 ? sa + sb : 1) * 10000) / 10000];
      }
      p.path = out;
      p.pathL = R.L;
      p.motion = "acted";
      log("info", "ui:part-acted", { frames: known.filter(Boolean).length, of: N });
      partsChanged();
      refresh();
    }
    // ---- smart select: tap something and the part takes its shape (see smart.js)
    // SM.st: unknown → none (not in the app) | absent | downloading | ready | error. The picture is looked at
    // once when the Parts tab opens, so taps are answered quickly.
    const SM = { st: "unknown", pct: 0, msg: "", broken: "", later: !!store.get("waas-smart-later", false), checking: false, failKey: "" };
    let smartInst = null;
    const smart = () => smartInst || (smartInst = WAAS.smart.create({ call: (...a) => netCall(...a), version: P.appVersion || "",
      base: new URL(window.WAAS_SMART_BASE || "/__waas_shared__/", location.href).href }));
    const smartOn = () => SM.st === "ready" && !SM.broken && !!WAAS.smart;
    const smartKey = () => { const d = srcDims(); return picImg.src + "|" + (d ? d.w + "x" + d.h : ""); };
    // The fit square of the picture: the space parts live in.
    const drawFit = (ctx, side) => {
      const d = srcDims(), u = Math.min(1 / d.w, 1 / d.h), W1 = d.w * u, H1 = d.h * u;
      ctx.drawImage(picImg, side * (0.5 - W1 / 2), side * (0.5 - H1 / 2), side * W1, side * H1);
    };
    function smartCheck() {
      if (SM.st !== "unknown" || SM.checking || !WAAS.smart) return;
      if (!smart().supported()) { SM.st = "none"; return; }
      SM.checking = true;
      smart().check().then((st) => { SM.st = st; SM.mb = smart().mb || 20; }).catch(() => { SM.st = "absent"; })
        .finally(() => { SM.checking = false; refresh(); smartWarm(); });
    }
    function smartWarm() {
      if (!smartOn() || !editingParts() || !picImg.complete || !picImg.naturalWidth || !srcDims()) return;
      const key = smartKey(), sm = smart();
      if (sm.encodedKey === key || (sm.encoding && sm.encoding.key === key) || SM.failKey === key) return;
      sm.prepare(key, drawFit, true).then(() => { partHints(); }).catch((e) => {
        SM.failKey = key;
        log("warn", "ui:smart-prepare", String(e.message || e));
        if (!sm.encodedKey) { SM.broken = String(e.message || e); refresh(); }
      });
    }
    async function smartDownload() {
      if (SM.st === "downloading") return;
      SM.st = "downloading"; SM.pct = 0; SM.msg = ""; SM.broken = ""; SM.failKey = "";
      refresh();
      try {
        await smart().download((f) => { SM.pct = f; smartCardRefresh(); });
        SM.st = "ready";
        ptoast(CE.on ? T("Smart select is ready: tap away") : T("Smart select is ready: tap what should move"));
        smartWarm();
      } catch (e) {
        SM.st = "error"; SM.msg = String(e.message || e);
      }
      refresh();
    }
    // First tap: find the shape there and make it a part.
    function smartAdd(pt) {
      const B = cropBox.clientWidth, f = pView().toFit(pt.x / B, pt.y / B);
      if (f.x < 0 || f.y < 0 || f.x > 1 || f.y > 1) { ptoast(T("Tap on the picture.")); return; }
      startShape(-1, [[f.x, f.y, 1]], pt);
    }
    // Choosing a shape for part i (-1: a new part) from taps [x, y, 1 = in | 0 = out] (fit units).
    function startShape(i, pts, at) {
      if (PV.playing || PV.starting) stopPreview();
      PT.mode = "shape";
      PT.shape = { i, pts, res: null, idx: 0, running: false, waiting: false, dirty: false, tries: 0, at };
      log("info", "ui:smart-start", { part: i, taps: pts.length });
      refresh(); drawParts(); renderPreview();
      runShape();
    }
    function endShape() {
      const sh = PT.shape;
      PT.shape = null;
      if (PT.mode === "shape") PT.mode = null;
      if (sh && sh.i >= 0 && S.parts[sh.i] && !PV.playing && !PV.starting) startPreview();
    }
    function shapeTap(pt) {
      const sh = PT.shape;
      if (!sh) return;
      const B = cropBox.clientWidth, f = pView().toFit(pt.x / B, pt.y / B);
      if (f.x < 0 || f.y < 0 || f.x > 1 || f.y > 1) { ptoast(T("Tap on the picture.")); return; }
      if (sh.pts.length >= 20) { ptoast(T("That's as many taps as one shape can take.")); return; }
      // Inside the shape: take that away. Outside: add it.
      let inside = false;
      const cur = sh.res && sh.res.shapes[sh.idx];
      if (cur) { const N = sh.res.N; inside = !!cur.bits[Math.min(N - 1, Math.floor(f.y * N)) * N + Math.min(N - 1, Math.floor(f.x * N))]; }
      sh.pts.push([f.x, f.y, inside ? 0 : 1]);
      runShape();
    }
    async function runShape() {
      const sh = PT.shape;
      if (!sh) return;
      if (sh.running) { sh.dirty = true; return; }
      sh.running = true;
      partHints(); drawParts();
      try {
        do {
          sh.dirty = false;
          const pts = sh.pts.slice(), key = smartKey(), sm = smart();
          sh.waiting = sm.encodedKey !== key;
          partHints(); drawParts();
          let r;
          try {
            await sm.prepare(key, drawFit);
            sh.waiting = false; partHints();
            r = await sm.segment(key, pts.map((q) => [q[0], q[1]]), pts.map((q) => q[2]));
          } catch (e) {
            // The worker forgot the picture (restarted): look again, once.
            if (/not-encoded/.test(e.message) && sh.tries++ < 1) { sh.dirty = true; continue; }
            throw e;
          }
          if (PT.shape !== sh) return;
          if (sh.dirty) continue; // more taps came meanwhile: ask again with all of them
          sh.res = r;
          if (!useShape(sh, r.best)) {
            // The last tap took everything away (or found nothing): forget it.
            if (sh.pts.length > 1) { sh.pts.pop(); ptoast(T("That would leave nothing, so that tap was ignored.")); sh.dirty = true; }
            else { ptoast(T("Nothing found there. Try another spot.")); PT.shape = null; PT.mode = "place"; return; }
          }
        } while (sh.dirty && PT.shape === sh);
      } catch (e) {
        log("warn", "ui:smart", String(e.message || e));
        if (PT.shape === sh) {
          PT.shape = null; PT.mode = null;
          if (sh.i < 0 && sh.at) { addPartAt(sh.at, true); ptoast(T("Smart select didn't work this time, so here is an oval to adjust.")); }
          else ptoast(T("Smart select didn't work: ") + (e.message || e));
        }
      } finally {
        sh.running = false; sh.waiting = false;
        partHints(); drawParts(); refresh();
      }
    }
    // Makes shape k of the last answer the part's shape. False when it leaves nothing.
    function useShape(sh, k) {
      const r = sh.res, N = r.N, sp = r.shapes[k];
      if (!sp) return false;
      const fm = PARTS.fromMask(sp.bits, N, sh.pts.filter((q) => q[2]).map((q) => [q[0], q[1]]));
      if (!fm) return false;
      let joint = null;
      for (let j = k + 1; j < r.shapes.length && !joint; j++) joint = PARTS.jointOf(sp.bits, r.shapes[j].bits, N);
      sh.idx = k;
      const r4 = (x) => Math.round(x * 10000) / 10000;
      const fields = { x: fm.x, y: fm.y, rx: fm.rx, ry: fm.ry, a: fm.a, mask: fm.mask, pts: sh.pts.map((q) => [r4(q[0]), r4(q[1]), q[2]]), joint: joint ? [r4(joint[0]), r4(joint[1])] : null };
      let p = sh.i >= 0 ? S.parts[sh.i] : null;
      if (!p) {
        if (S.parts.length >= PARTS.MAX) { ptoast(T("Up to {0} moving parts.", PARTS.MAX)); return true; }
        p = PARTS.make(fm.x, fm.y, 0.1);
        Object.assign(p, fields, { amt: 1 });
        S.parts.push(p);
        sh.i = PT.sel = S.parts.length - 1;
        log("info", "ui:part-add", { n: S.parts.length, smart: true, area: +fm.area.toFixed(3) });
      } else {
        const ox = p.x, oy = p.y;
        Object.assign(p, fields);
        p.strokes = p.strokes.map((st) => ({ ...st, x: st.x + ox - p.x, y: st.y + oy - p.y }));
      }
      fixPivot(p);
      partsChanged();
      noteSoon();
      return true;
    }
    function shapeStep(d) {
      const sh = PT.shape;
      if (!sh || !sh.res || sh.running) return;
      const k = clamp(sh.idx + d, 0, sh.res.shapes.length - 1);
      if (k !== sh.idx) useShape(sh, k);
      partHints(); drawParts(); refresh();
    }
    for (const b of [partSize, pUndoTap, pSmaller, pBigger]) b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    pSmaller.addEventListener("click", (ev) => { ev.stopPropagation(); if (CE.on) ceShape(-1); else shapeStep(-1); });
    pBigger.addEventListener("click", (ev) => { ev.stopPropagation(); if (CE.on) ceShape(1); else shapeStep(1); });
    pUndoTap.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const sh = PT.shape;
      if (!sh || sh.running || sh.pts.length < 2) return;
      sh.pts.pop();
      runShape();
    });
    // Smart shape for the selected part: goes on from its taps (if it is still where they were).
    function smartShapeFor() {
      const p = selPart();
      if (!p) return;
      if (!smartOn()) {
        SM.later = false; store.set("waas-smart-later", false);
        refresh();
        smartCard.scrollIntoView({ behavior: "smooth", block: "center" });
        if (SM.st !== "downloading") ptoast(SM.broken ? T("Smart select isn't working on this phone.") : T("Smart select needs a one-time download first."));
        return;
      }
      const first = p.mask && p.pts && p.pts.find((q) => q[2]);
      const pts = first && PARTS.covers(p, first[0], first[1]) ? p.pts.map((q) => q.slice()) : [[p.x, p.y, 1]];
      const r = cropBox.getBoundingClientRect(), vh = window.innerHeight || 0;
      if (r.top < 40 || r.bottom > vh - 60) cropBox.scrollIntoView({ behavior: "smooth", block: "center" });
      startShape(PT.sel, pts, null);
    }
    // The offer (and the download's progress) in the Parts tab.
    const smartText = h("div", { class: "muted" });
    const smartBarIn = h("div"), smartBar = h("div", { class: "bar", style: "display:none" }, smartBarIn);
    const smartGet = h("button", { class: "btn", onclick: () => { if (SM.broken && SM.st === "ready") { SM.broken = ""; SM.failKey = ""; smart().stop(); refresh(); smartWarm(); } else smartDownload(); } });
    const smartLater = h("button", { class: "link", onclick: () => { SM.later = true; store.set("waas-smart-later", true); refresh(); } }, T("Not now"));
    const smartCard = h("div", { class: "smartcard", style: "display:none" }, h("b", null, ic("sparkles"), T("Smart select")), smartText, smartBar,
      h("div", { class: "row", style: "margin-top:8px" }, smartGet, h("span", { class: "grow" }), smartLater));
    const smartLink = h("button", { class: "link", style: "display:none;margin-top:6px", onclick: () => { SM.later = false; store.set("waas-smart-later", false); refresh(); } },
      T("✨ Smart select: parts that take the exact shape"));
    function smartCardRefresh() {
      const st = SM.st, mb = SM.mb || 20;
      const offer = st === "absent" || st === "error" || st === "downloading" || (st === "ready" && !!SM.broken);
      smartCard.style.display = offer && (!SM.later || st === "downloading" || !!SM.broken) ? "" : "none";
      smartLink.style.display = offer && SM.later && st !== "downloading" && !SM.broken ? "" : "none";
      smartBar.style.display = st === "downloading" ? "" : "none";
      smartBarIn.style.width = Math.round(SM.pct * 100) + "%";
      smartText.textContent = st === "downloading" ? T("Downloading… {0}%. You can keep editing meanwhile.", Math.round(SM.pct * 100))
        : SM.broken ? T("Smart select couldn't start on this phone (") + SM.broken + (CE.on ? T("). The brush still works.") : T("). Plain ovals still work."))
          : st === "error" ? SM.msg + (CE.on ? T(" (The brush works meanwhile.)") : T(" (Ovals still work meanwhile.)"))
            : CE.on ? T("Tap a person or a thing to take out exactly that, even when they touch. It needs a one-time {0} MB download; then it works offline, and your photos stay on your phone.", mb)
            : T("Tap a hand, a face or a whole person and the part takes its exact shape. It needs a one-time {0} MB download; then it works offline, and your photos stay on your phone.", mb);
      smartLink.textContent = CE.on ? T("✨ Smart select: take out exactly what you tap") : T("✨ Smart select: parts that take the exact shape");
      smartText.classList.toggle("err", st === "error" || !!SM.broken);
      smartGet.style.display = st === "downloading" ? "none" : "";
      smartGet.textContent = SM.broken && st === "ready" ? T("Try again") : st === "error" ? T("Try again") : T("Download ({0} MB)", mb);
      smartGet.disabled = G.busy;
      smartLater.style.display = st === "downloading" || SM.broken ? "none" : "";
    }
    // ---- the Parts tab
    const partChips = h("div", { class: "chips" });
    // Picks a tool for the square (or puts it away), and brings the square into view to use it.
    function partTool(mode) {
      const was = PT.mode;
      PT.mode = PT.mode === mode ? null : mode;
      PT.brushAt = null;
      if (was === "shape" && PT.mode !== "shape") endShape();
      if (PT.mode === "act" && !PV.playing && !PV.starting) startPreview();
      if (PT.mode) {
        const r = cropBox.getBoundingClientRect(), vh = window.innerHeight || 0;
        if (r.top < 40 || r.bottom > vh - 60) cropBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      refresh(); drawParts(); renderPreview();
    }
    partDone.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    pZoom.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    pZoom.addEventListener("click", (ev) => { ev.stopPropagation(); if (CE.on) ceView(1, 0.5, 0.5); else zoomOut(); });
    partDone.addEventListener("click", (ev) => { ev.stopPropagation(); if (CE.on) ceDone(); else partTool(PT.mode); });
    const addPartBtn = chipBtn("plus", T("Add a part"), () => partTool("place"));
    const partIntro = h("div", { class: "muted", style: "margin-top:8px" });
    const pMotionBtns = PARTS.MOTIONS.map((m) => ({ id: m.id, b: chipBtn(MOTION_ICON[m.id] || m.icon, m.label, () => setPart({ motion: m.id }, true)) }));
    const pMotionNote = h("div", { class: "muted", style: "margin-top:6px" });
    // Bend the picture around the part, or cut the part out (it moves on its own, the gap behind it filled in).
    const pBendBtn = chipBtn("wave", T("Bends along"), () => setPart({ cut: false }, true));
    const pCutBtn = chipBtn("scissors", T("Cut out"), () => setPart({ cut: true }, true));
    const pCutNote = h("div", { class: "muted", style: "margin-top:6px" });
    const pCutBox = h("div", null, h("label", { class: "f", style: "margin-top:12px" }, T("The picture around it")), h("div", { class: "chips" }, pBendBtn, pCutBtn), pCutNote);
    // What the cut-out note says, including how far filling in the gap got (updated as it goes).
    function partCutNote() {
      const p = selPart();
      if (!p) return;
      // The photo's cut-out parts are filled in together (as the preview and the sticker use them); start now.
      const e = p.cut && PARTS.isCut(p) && srcDims() ? fillEntry(photoSrc(), S.parts, srcDims()) : null;
      if (e && !e.good) wantFill(e);
      const busy = e && !e.good && !e.failed;
      pCutNote.textContent = !p.cut ? T("Bends along: the picture around it stretches with it, so nothing tears or leaves a gap.")
        : T("Cut out: it moves on its own, like a paper cut-out, and the gap it leaves is filled in from what's around it. Good for a waving hand.")
          + (busy ? " " + T("Filling in the gap…") + (FILLS.job && FILLS.job.e === e ? " " + Math.round(e.pct * 100) + "%" : "") : "")
          + (!p.mask && !p.strokes.length ? " " + (SM.st === "none" || SM.st === "unknown" ? T("Tip: Paint more / less makes the cut follow the outline.") : T("Tip: Smart shape makes the cut follow the outline of a hand or a head.")) : "");
    }
    const pWhenBtns = PARTS.WHENS.map((w) => ({ id: w.id, b: chipBtn(null, w.label, () => setPart({ when: w.id }, true)) }));
    const pWhenNote = h("div", { class: "muted", style: "margin-top:6px" });
    const pWhenBox = h("div", null, h("label", { class: "f", style: "margin-top:12px" }, T("When")), h("div", { class: "chips" }, pWhenBtns.map((x) => x.b)), pWhenNote);
    const slider = (min, max, step) => h("input", { type: "range", class: "range", min: String(min), max: String(max), step: String(step) });
    const setSlider = (el, v) => { if (+el.value !== v) el.value = String(v); el.style.setProperty("--p", ((+el.value - +el.min) / (+el.max - +el.min)) * 100 + "%"); };
    const pAmtIn = slider(0, PARTS.AMT_MAX * 100, 5), pAmtVal = h("span", { class: "val" }), pCapNote = h("div", { class: "muted" });
    const pAmtBox = h("div", null, h("label", { class: "f" }, T("Amount: "), pAmtVal), pAmtIn, pCapNote);
    const pSpeedIn = slider(PARTS.SPEED_MIN * 2, PARTS.SPEED_MAX * 2, 1), pSpeedVal = h("span", { class: "val" });
    const pSpeedBox = h("div", null, h("label", { class: "f" }, T("Speed: "), pSpeedVal), pSpeedIn);
    const pSoftIn = slider(10, 100, 5), pSoftVal = h("span", { class: "val" }), pSoftNote = h("div", { class: "muted" });
    const pOppBtn = toggleBtn("swap", T("Opposite timing"), () => setPart({ opp: !selPart().opp }));
    const pSquashBtn = toggleBtn("squash", T("Shorter instead"), () => setPart({ squash: !selPart().squash }));
    const pActBtn = chipBtn("hand", T("Act it out"), () => partTool("act"));
    const pPaintBtn = chipBtn("brush", T("Paint more"), () => partTool("paint"));
    const pEraseBtn = chipBtn("eraser", T("Paint less"), () => partTool("erase"));
    const pSmartBtn = chipBtn("sparkles", T("Smart shape"), () => (PT.mode === "shape" ? partTool("shape") : smartShapeFor()));
    const pToolNote = h("div", { class: "muted", style: "margin-top:6px" });
    const pResetShape = h("button", { class: "link", onclick: () => { if (PT.mode === "shape") partTool("shape"); setPart({ strokes: [], mask: null, pts: null, joint: null }); } }, ic("reset"), T("Back to the plain oval"));
    const pRemove = h("button", { class: "btn", onclick: () => {
      if (PT.sel < 0) return;
      noteNow();
      S.parts.splice(PT.sel, 1);
      PT.sel = Math.min(PT.sel, S.parts.length - 1);
      PT.mode = null;
      partsChanged(); refresh();
      ptoast(T("Part removed"), true);
    } }, T("Remove this part"));
    pAmtIn.addEventListener("input", () => setPart({ amt: +pAmtIn.value / 100 }));
    pSpeedIn.addEventListener("input", () => setPart({ speed: +pSpeedIn.value / 2 }));
    pSoftIn.addEventListener("input", () => setPart({ soft: +pSoftIn.value / 100 }));
    const partEdit = h("div", { style: "display:none" },
      h("label", { class: "f", style: "margin-top:12px" }, T("Motion")), h("div", { class: "chips" }, pMotionBtns.map((x) => x.b)), pMotionNote,
      pCutBox, pWhenBox, pAmtBox, pSpeedBox,
      h("label", { class: "f" }, T("Soft edge: "), pSoftVal), pSoftIn, pSoftNote,
      h("div", { class: "tlist", style: "margin-top:8px" }, pOppBtn, pSquashBtn),
      h("label", { class: "f", style: "margin-top:14px" }, T("Fine-tune")),
      h("div", { class: "chips" }, pSmartBtn, pActBtn, pPaintBtn, pEraseBtn), pToolNote,
      h("div", { class: "row" }, pResetShape, h("span", { class: "grow" }), pRemove));
    const partSlideNote = h("div", { class: "note", style: "display:none;margin:0 0 10px" });
    panes.parts.append(partSlideNote, partChips, partIntro, smartCard, smartLink, partEdit);
    let chipKey = "";
    refreshers.add(() => {
      // The zoom is only for editing parts: leaving the tab shows the whole square again.
      if (PT.vz && !editingParts()) PT.vz = null;
      if (PT.vcKey !== JSON.stringify(vCrop())) applyCrop();
      if (!partsOn()) { PT.mode = null; PT.shape = null; PT.sel = -1; drawParts(); partHints(); return; }
      if (S.tab !== "parts" && PT.mode) { if (PT.mode === "shape") endShape(); PT.mode = null; }
      if (PT.mode !== "shape" && PT.shape) PT.shape = null;
      if (editingParts()) { smartCheck(); smartWarm(); }
      smartCardRefresh();
      partHints();
      if (PT.sel >= S.parts.length) PT.sel = S.parts.length - 1;
      if (PT.sel < 0 && S.parts.length) PT.sel = 0;
      const busy = G.busy, p = selPart();
      const ck = S.parts.map((x) => x.motion + (x.cut ? "✂" : "")).join() + "|" + PT.sel + "|" + busy + "|" + PT.mode;
      if (ck !== chipKey) {
        chipKey = ck;
        partChips.replaceChildren(...S.parts.map((x, i) => h("button", { class: "chipb" + (i === PT.sel ? " on" : ""), disabled: busy, onclick: () => { PT.sel = i; PT.mode = null; refresh(); drawParts(); } },
          `${i + 1} · ${PARTS.motionOf(x.motion).label}${x.cut ? " ✂" : ""}`)), addPartBtn);
      }
      addPartBtn.classList.toggle("on", PT.mode === "place");
      addPartBtn.disabled = busy || S.parts.length >= PARTS.MAX;
      const sv = S.visual.kind === "slides" ? S.visual : null;
      partSlideNote.style.display = sv ? "" : "none";
      if (sv) partSlideNote.textContent = T("Each photo has its own moving parts: tap another photo above to give it some. Here ▶ plays just this photo.");
      partIntro.textContent = PT.mode === "place" ? (smartOn() ? T("Now tap what should move, in the square: a hand, a head, a whole person… It takes that shape.") : T("Now tap what should move, in the square."))
        : PT.mode === "shape" ? T("Not quite? Tap outside the shape to add to it, inside to take away, or use − Smaller / Bigger ＋ on the square (say hand → arm → whole person). Then ✓ Done.")
        : !S.parts.length ? T("Make part of the picture move: a wobbling belly, a talking mouth, a waving arm, a head that bobs to the beat. Tap what should move, in the square (pinch it to zoom in for precision).")
          : selPart() && selPart().mask ? T("Drag the shape to move it, and the arrow for the direction and how far. Pinch on it to resize and turn; pinch elsewhere to zoom in.")
            : T("Drag the oval to move it, its white dots to size and turn it, and the arrow for the direction and how far. Pinch on it to resize; pinch elsewhere to zoom in.");
      partEdit.style.display = p ? "" : "none";
      if (!p) { drawParts(); return; }
      const m = PARTS.motionOf(p.motion), acted = p.motion === "acted";
      for (const x of pMotionBtns) {
        x.b.classList.toggle("on", p.motion === x.id);
        x.b.style.display = x.id === "acted" && !p.path ? "none" : "";
        x.b.disabled = busy;
      }
      pMotionNote.textContent = m.desc + (m.pivot ? T(" Drag the yellow dot to move the pivot.") : "");
      pBendBtn.classList.toggle("on", !p.cut); pCutBtn.classList.toggle("on", !!p.cut);
      pBendBtn.disabled = pCutBtn.disabled = busy;
      partCutNote();
      pWhenBox.style.display = acted ? "none" : "";
      for (const x of pWhenBtns) {
        x.b.classList.toggle("on", p.when === x.id);
        x.b.style.display = x.id === "hits" && !S.layers.length && p.when !== "hits" ? "none" : "";
        x.b.disabled = busy;
      }
      const hasSound = !!soundPeaks() || !!(SND.env && SND.key === S.sndKey);
      pWhenNote.textContent = p.when === "beat" ? (hasSound ? T("Kicks on the beats of your sound.") : T("Kicks twice a second until you choose a sound below."))
        : p.when === "sound" ? (hasSound ? T("Follows how loud your sound is. For a talking mouth: Stretch on the jaw, arrow down.") : T("Follows how loud your sound is, once you choose one below."))
          : p.when === "hits" ? (S.layers.length ? T("Kicks each time one of your extra sounds starts.") : T("Add extra sounds below (Sound → Extra sounds) to use this."))
            : T("Repeats evenly, rounded so the sticker loops without a jump.");
      pAmtBox.style.display = acted ? "none" : "";
      setSlider(pAmtIn, Math.round(p.amt * 100));
      pAmtVal.textContent = Math.round(p.amt * 100) + "%";
      let cap = 1;
      try { const P = curPlan(); cap = P.parts[PT.sel] ? P.parts[PT.sel].cap : 1; } catch (e) { /* ignore */ }
      pCapNote.textContent = p.cut ? "" : p.amt > 0 && cap < 0.97 ? T("Held back so the picture doesn't tear. A softer edge, a bigger part or Cut out lets it move further.")
        : p.amt > 1.001 ? T("Over 100%, more of the picture around it stretches along.") : "";
      pCapNote.style.display = pCapNote.textContent ? "" : "none";
      const speedUsed = !acted && (p.when === "steady" || p.motion === "shake" || p.motion === "wave");
      pSpeedBox.style.display = speedUsed ? "" : "none";
      setSlider(pSpeedIn, Math.round(p.speed * 2));
      const L = PV.L || 3, n = Math.max(1, Math.round(p.speed * L));
      pSpeedVal.textContent = p.motion === "shake" ? (p.speed <= 1 ? T("slow") : p.speed >= 3 ? T("fast") : T("medium")) : T("{0} a second", WAAS.i18n.num((n / L).toFixed(n / L >= 10 ? 0 : 1).replace(/\.0$/, "")));
      setSlider(pSoftIn, Math.round(p.soft * 100));
      pSoftVal.textContent = Math.round(p.soft * 100) + "%";
      pSoftNote.textContent = p.cut ? T("How softly the cut-out's edge fades into what's behind it.") : "";
      pSoftNote.style.display = p.cut ? "" : "none";
      pOppBtn.style.display = acted ? "none" : "";
      pOppBtn.classList.toggle("on", p.opp);
      pSquashBtn.style.display = p.motion === "stretch" ? "" : "none";
      pSquashBtn.classList.toggle("on", p.squash);
      for (const [b, md] of [[pSmartBtn, "shape"], [pActBtn, "act"], [pPaintBtn, "paint"], [pEraseBtn, "erase"]]) { b.classList.toggle("on", PT.mode === md); b.disabled = busy; }
      pSmartBtn.style.display = SM.st === "none" || SM.st === "unknown" ? "none" : "";
      pToolNote.textContent = PT.mode === "shape" ? "" : PT.mode === "act" ? (PT.rec ? T("Recording… lift your finger to stop.")
        : acted ? T("Done: it replays your movement. Press the part again to redo it, or tap ✓ Done.")
          : T("While it plays, press the part and move your finger: the part does what you do. Lift to stop; press again to redo it."))
        : PT.mode === "paint" ? T("Paint over more of the picture that should move with this part.")
          : PT.mode === "erase" ? T("Paint over what should stay still.")
            : acted ? T("It replays your movement. Pick another motion to use that instead, or ✋ to act it again.") : "";
      pToolNote.style.display = pToolNote.textContent ? "" : "none";
      pResetShape.style.display = p.strokes.length || p.mask ? "" : "none";
      for (const el of [pAmtIn, pSpeedIn, pSoftIn, pRemove, pResetShape]) el.disabled = busy;
      drawParts();
    });

    // ---------------------------------------------------------------- 2. sound
    const ownBtn = h("button", { textContent: T("Video") });
    const fileBtn = h("button", { textContent: T("File") });
    const micBtn = h("button", { textContent: T("Record") });
    const webBtn = h("button", { textContent: T("Search") });
    const noneBtn = h("button", { textContent: T("None") });
    // Without a sound: a plain sticker. Photos that move and slideshows need a length.
    const SILENT_LENS = [0, 2, 3, 4, 6, 8, 10];
    const silentNote = h("div", { class: "muted" });
    const silentLenBtns = SILENT_LENS.map((v) => ({ v, b: h("button", { class: "chipb", textContent: v ? v + " s" : T("Auto"), onclick: () => { S.silentLen = v; refresh(); } }) }));
    const silentLenBox = h("div", null, h("label", { class: "f", style: "margin-top:10px" }, T("How long it lasts")), h("div", { class: "chips" }, silentLenBtns.map((x) => x.b)));
    const silentBox = h("div", { class: "silent", style: "display:none;margin-top:12px" }, silentNote, silentLenBox);
    const audInput = h("input", { type: "file", accept: "audio/*,video/*", style: "display:none" });
    const audPick = h("button", { class: "big alt", textContent: T("Choose audio or video file") });
    const audInfo = h("div", { class: "muted", style: "margin-top:8px" });
    const aTrim = makeTrimmer("audio", { onPlay: () => stopAll() });
    const matchBtn = h("button", { class: "btn" });
    const matchInfo = h("span", { class: "muted grow" });
    const aWrap = h("div", { style: "display:none" }, aTrim.el, h("div", { class: "row" }, matchBtn, matchInfo));
    const recBtn = h("button", { class: "rec", textContent: T("REC") });
    const recInfo = h("div", { class: "muted" }, T("Tap to start recording. Tap again to stop."));
    const recBox = h("div", { class: "row", style: "display:none;gap:14px" }, recBtn, h("div", { class: "grow" }, recInfo));
    const fitSel = h("select", null,
      h("option", { value: "auto", textContent: T("Automatic (never cut the picture short)") }),
      h("option", { value: "repetir", textContent: T("Sticker as long as the sound (picture loops or is cut)") }),
      h("option", { value: "congelar", textContent: T("Hold the last frame until the sound ends") }),
      h("option", { value: "independiente", textContent: T("Keep each one's own length") }));
    fitSel.addEventListener("change", () => { S.fit = fitSel.value; refresh(); });
    const fitWrap = h("div", { style: "display:none" }, h("label", { class: "f" }, T("If picture and sound have different lengths")), fitSel);
    const qInput = h("input", { type: "search", placeholder: T("Meme sounds: bruh, vine boom…"), enterKeyHint: "search" });
    const qBtn = h("button", { class: "btn on", textContent: T("Search") });
    const searchInfo = h("div", { class: "muted", style: "margin-top:6px" });
    const results = h("div", { class: "results" });
    const moreBtn = h("button", { class: "btn", textContent: T("More results"), style: "display:none;margin-top:8px" });
    const siteBtns = [["memes", T("Meme sounds")], ["youtube", "YouTube"]].map(([id, label]) => ({ id, b: h("button", { onclick: () => setSite(id, qInput.value.trim()) }, label) }));
    const siteSeg = h("div", { class: "seg", style: "margin-bottom:10px" }, siteBtns.map((x) => x.b));
    const ytInfo = h("div", { class: "muted", style: "margin-top:6px" });
    const ytResults = h("div", { class: "results ytlist" });
    const ytMore = h("button", { class: "btn", textContent: T("More results"), style: "display:none;margin-top:8px" });
    const webTip = tip(T("Sounds from myinstants.com (community uploads). Tap play to listen, «Use» to add it."));
    const ytTip = tip(T("The sound comes from YouTube, only the part you use. YouTube changes often, so this may stop working until an update."));
    const searchBox = h("div", { style: "display:none" }, siteSeg,
      h("div", { class: "row nowrap", style: "margin-top:0" }, qInput, qBtn), searchInfo, results, moreBtn, ytInfo, ytResults, ytMore,
      webTip, ytTip);
    const soundSummary = h("div", { class: "muted", style: "margin-top:10px" });
    const ownNote = h("div", { class: "muted", style: "display:none;margin-top:8px" }, T("The sticker uses the clip you chose above, with its sound."));

    // ---- sound effects: same layout as the picture effects (bar with ▶ + summary + reset, then tabs)
    const setAfx = (patch) => {
      S.afx = AFX.normalize({ ...S.afx, ...patch });
      log("info", "ui:sound-effects", { [Object.keys(patch)[0]]: Object.values(patch)[0] });
      refresh();
    };
    const sndPlay = h("button", { class: "playfab", title: T("Play the sticker's sound"), "aria-label": T("Play the sticker's sound") }, ic("play"));
    const sfxSummary = h("span", { class: "muted grow" });
    const sfxReset = h("button", { class: "link", textContent: T("Reset sound effects") });
    sfxReset.addEventListener("click", () => { noteNow(); S.afx = AFX.normalize({}); gapIn.value = String(Math.round(AFX.DEFAULTS.gap * 100)); refresh(); ptoast(T("Sound effects reset"), true); });
    const sfxBar = h("div", { class: "fxbar", style: "margin-top:12px" }, sndPlay, sfxSummary, sfxReset);
    const fmtX = (v) => (v === 0.5 ? "½" : v === 0.75 ? "¾" : v === 1.25 ? "1¼" : v === 1.5 ? "1½" : String(v)) + "×";
    // Speed
    const aSpeedBtns = AFX.SPEEDS.map((v) => ({ v, b: h("button", { textContent: fmtX(v), onclick: () => setAfx({ speed: v }) }) }));
    const aDirBtns = AFX.DIRS.map((d) => ({ id: d.id, b: h("button", { textContent: d.label, onclick: () => setAfx({ dir: d.id }) }) }));
    const keepBtn = toggleBtn("music", T("Keep the voice pitch"), () => setAfx({ keepPitch: !S.afx.keepPitch }));
    const aSpeedCtl = h("div", null,
      h("label", { class: "f", style: "margin-top:0" }, T("Speed")), h("div", { class: "seg sm" }, aSpeedBtns.map((x) => x.b)),
      h("label", { class: "f", style: "margin-top:12px" }, T("Direction")), h("div", { class: "seg" }, aDirBtns.map((x) => x.b)));
    const aSpeedNote = h("div", { class: "muted", style: "margin-top:10px" });
    // Loop
    const loopBtns = AFX.LOOPS.map((l) => ({ id: l.id, b: h("button", { textContent: l.label, onclick: () => setAfx({ loop: l.id }) }) }));
    const loopNote = h("div", { class: "muted", style: "margin-top:10px" });
    // Pitch
    const pitchBtns = AFX.PITCHES.map((x) => ({ v: x.v, b: h("button", { textContent: x.label, onclick: () => setAfx({ pitch: x.v }) }) }));
    // Effects
    const aFilterBtns = AFX.FILTERS.map((f) => ({ id: f.id, b: chipBtn(null, f.label, () => setAfx({ filter: f.id })) }));
    const aFilterNote = h("div", { class: "muted", style: "margin-top:10px" });
    // Overlap
    const copyBtns = AFX.COPIES.map((n) => ({ n, b: h("button", { textContent: n === 1 ? T("Off") : String(n), onclick: () => setAfx({ copies: n }) }) }));
    const gapIn = h("input", { type: "range", class: "range", min: String(Math.round(AFX.GAP_MIN * 100)), max: String(Math.round(AFX.GAP_MAX * 100)), step: "5", value: String(Math.round(AFX.DEFAULTS.gap * 100)) });
    const gapVal = h("span", { class: "val" });
    gapIn.addEventListener("input", () => { S.afx = AFX.normalize({ ...S.afx, gap: +gapIn.value / 100 }); refresh(); });
    gapIn.addEventListener("change", () => log("info", "ui:sound-effects", { gap: S.afx.gap }));
    const riseBtn = toggleBtn("rise", T("Each copy higher"), () => setAfx({ rising: !S.afx.rising }));
    const gapBox = h("div", null,
      h("label", { class: "f", style: "margin-top:12px" }, T("Time between copies: "), gapVal), gapIn,
      h("div", { class: "row nowrap muted", style: "margin-top:0;justify-content:space-between;font-size:12px" }, h("span", null, T("Close together")), h("span", null, T("One after another"))),
      h("div", { class: "tlist", style: "margin-top:8px" }, riseBtn));
    const overlapNote = h("div", { class: "muted", style: "margin-top:10px" });
    // Volume
    const volBtns = [["fadeIn", T("Fade in")], ["fadeOut", T("Fade out")], ["louder", T("Louder")]]
      .map(([k, label]) => ({ k, b: toggleBtn(k, label, () => setAfx({ [k]: !S.afx[k] })) }));
    const sPanes = {
      trim: h("div", { class: "pane" }, h("div", { class: "fileui" }, audPick, audInfo, aWrap)),
      speed: h("div", { class: "pane" }, aSpeedCtl, h("div", { class: "tlist", style: "margin-top:10px" }, keepBtn), aSpeedNote),
      loop: h("div", { class: "pane" }, h("label", { class: "f", style: "margin-top:0" }, T("Loop the sound over the picture")),
        h("div", { class: "seg" }, loopBtns.map((x) => x.b)), loopNote, fitWrap),
      pitch: h("div", { class: "pane" }, h("label", { class: "f", style: "margin-top:0" }, T("Voice")), h("div", { class: "seg sm" }, pitchBtns.map((x) => x.b)),
        tip(T("Changes how high or deep it sounds without changing its length."))),
      effects: h("div", { class: "pane" }, h("div", { class: "chips" }, aFilterBtns.map((x) => x.b)), aFilterNote),
      overlap: h("div", { class: "pane" }, h("label", { class: "f", style: "margin-top:0" }, T("Overlapping copies")), h("div", { class: "seg" }, copyBtns.map((x) => x.b)), gapBox, overlapNote),
      volume: h("div", { class: "pane" }, h("div", { class: "tlist", style: "margin-top:0" }, volBtns.map((x) => x.b)),
        tip(T("«Louder» evens out and boosts quiet sounds without distorting them."))),
    };
    const STABS = [["trim", T("Trim")], ["speed", T("Speed")], ["loop", T("Loop")], ["pitch", T("Pitch")], ["effects", T("Effects")], ["overlap", T("Overlap")], ["volume", T("Volume")]];
    const STAB_ICON = { trim: "trim", speed: "gauge", loop: "repeat", pitch: "music", effects: "waves", overlap: "layers", volume: "speaker" };
    const sTabBtns = Object.fromEntries(STABS.map(([id, label]) => [id, h("button", { class: "tab", onclick: () => { S.stab = id; refresh(); } }, ic(STAB_ICON[id]), label)]));
    const sfxBox = h("div", { style: "display:none" }, sfxBar, h("div", { class: "tabs stabs" }, Object.values(sTabBtns)), Object.values(sPanes));

    // ---- extra sounds: a second channel of short sounds over the background, each starting at its own moment
    // (a boom on the punchline, a laugh at the end). A timeline as long as the sticker's sound: tap to put the
    // marker, add a sound there, drag sounds to move them.
    const MAX_LAYERS = 12;
    const LAY = { sel: null, cursor: 0, adding: null, seq: 0, drag: null, raf: 0, L: 0, envKey: "", msg: "" };
    const layInput = h("input", { type: "file", accept: "audio/*", style: "display:none" });
    const layCanvas = h("canvas");
    const layClips = h("div");
    const layCur = h("div", { class: "lcur" });
    const layHead = h("div", { class: "lplay" });
    const layTrack = h("div", { class: "ltrack", role: "group", "aria-label": T("Extra sounds timeline") }, layCanvas, layClips, layCur, layHead);
    const layEnd = h("span");
    const layIntro = h("div", { class: "muted", style: "margin-top:4px" });
    const layHelp = h("div", { class: "muted", style: "margin-top:6px" });
    const layAddBtn = h("button", { class: "btn on" });
    const layAddRow = h("div", { class: "row" }, layAddBtn);
    const layFileBtn = h("button", { textContent: T("File") });
    const layMicBtn = h("button", { textContent: T("Record") });
    const layWebBtn = h("button", { textContent: T("Search") });
    const layCancel = h("button", { class: "link", textContent: T("Cancel") });
    const layFromTxt = h("span", { class: "grow", style: "font-weight:600" });
    const layAddBox = h("div", { style: "margin-top:10px" });
    const layFrom = h("div", { class: "lsel", style: "display:none" },
      h("div", { class: "row nowrap", style: "margin-top:0" }, layFromTxt, layCancel),
      h("div", { class: "seg" }, layFileBtn, layMicBtn, layWebBtn), layAddBox);
    const lsName = h("span", { class: "name grow" });
    const lsClose = h("button", { class: "link", textContent: T("Done") });
    const lsAt = h("span", { class: "val" });
    const lsEarlier = h("button", { class: "btn", title: T("Start this sound earlier"), "aria-label": T("Start this sound earlier") }, ic("left"));
    const lsLater = h("button", { class: "btn", title: T("Start this sound later"), "aria-label": T("Start this sound later") }, ic("right"));
    const lsToMarker = h("button", { class: "link", textContent: T("Move to the marker") });
    const lsVol = h("input", { type: "range", class: "range", min: "0", max: "200", step: "5", value: "100" });
    const lsVolVal = h("span", { class: "val" });
    const lsHear = lab(h("button", { class: "btn" }), "play", T("Hear it"));
    const lsRemove = h("button", { class: "btn", textContent: T("Remove") });
    const lsNote = h("div", { class: "muted", style: "margin-top:6px" });
    const laySelBox = h("div", { class: "lsel", style: "display:none" },
      h("div", { class: "row nowrap", style: "margin-top:0" }, lsName, lsClose),
      h("div", { class: "row nowrap" }, h("span", { class: "muted grow" }, T("Starts at")), h("div", { class: "nudge" }, lsEarlier, lsAt, lsLater)),
      h("div", { class: "row", style: "margin:0;justify-content:flex-end" }, lsToMarker),
      h("label", { class: "f", style: "margin-top:4px" }, T("Volume: "), lsVolVal), lsVol,
      h("div", { class: "row" }, lsHear, lsRemove), lsNote);
    const bgVolIn = h("input", { type: "range", class: "range", min: "0", max: "100", step: "5", value: "100" });
    const bgVolVal = h("span", { class: "val" });
    const bgVolBox = h("div", { style: "display:none" },
      h("label", { class: "f" }, T("Background volume: "), bgVolVal), bgVolIn,
      h("div", { class: "muted" }, T("Turn the background down to make the extra sounds stand out.")));
    const layBox = h("div", { class: "lay", style: "display:none" },
      h("div", { class: "row nowrap", style: "margin-top:0" }, h("h3", null, T("Extra sounds"))),
      layIntro, layTrack, h("div", { class: "lscale" }, h("span", null, "0 s"), layEnd), layHelp,
      layAddRow, layFrom, laySelBox, bgVolBox, layInput);

    const r2 = (x) => Math.round(x * 100) / 100;
    const layerById = (id) => S.layers.find((x) => x.id === id) || null;
    const clampAt = (t) => Math.max(0, Math.min(Math.max(0, LAY.L - 0.05), t));
    const layName = (f) => {
      const n = (f && f.name ? f.name : "sound").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ").trim();
      return /^recording \d+$/i.test(n) ? T("Recording") : n.slice(0, 40) || "sound";
    };

    // Rows: sounds that overlap in time go one under the other.
    function layLanes(W) {
      const minT = W > 0 ? (40 / W) * LAY.L : 0;
      const ends = [], lane = new Map();
      for (const x of S.layers.slice().sort((a, b) => a.at - b.at)) {
        let k = ends.findIndex((e) => e <= x.at + 1e-3);
        if (k < 0) { k = ends.length; ends.push(0); }
        ends[k] = x.at + Math.max(x.len, minT);
        lane.set(x.id, k);
      }
      return { lane, n: Math.max(1, ends.length) };
    }
    function drawLayers() {
      const L = LAY.L;
      if (!(L > 0)) return;
      const W = layTrack.clientWidth;
      const { lane, n } = layLanes(W);
      const hgt = 10 + n * 28;
      if (layTrack.style.height !== hgt + "px") { layTrack.style.height = hgt + "px"; LAY.envKey = ""; }
      const have = new Map([...layClips.children].map((el) => [el.dataset.id, el]));
      for (const x of S.layers) {
        let el = have.get(x.id);
        have.delete(x.id);
        if (!el) { el = h("div", { class: "lclip" }); el.dataset.id = x.id; layClips.append(el); }
        const out = x.at >= L - 0.01;
        el.style.left = out ? "calc(100% - 14px)" : (x.at / L) * 100 + "%";
        el.style.width = out ? "14px" : (Math.min(x.len, L - x.at) / L) * 100 + "%";
        el.style.top = 5 + lane.get(x.id) * 28 + "px";
        if (el.textContent !== x.name) el.textContent = x.name;
        el.classList.toggle("sel", x.id === LAY.sel);
        el.classList.toggle("out", out);
        el.setAttribute("aria-label", T("{0}, starts at {1}", x.name, fmtT(x.at)));
      }
      for (const el of have.values()) el.remove();
      layCur.style.left = (Math.min(LAY.cursor, L) / L) * 100 + "%";
      drawLayWave();
    }
    // The sticker's whole sound (background + extra sounds) under the clips, once it is rendered.
    function drawLayWave() {
      const ok = SND.pcm && SND.env && SND.key === S.sndKey;
      const key = ok ? SND.key + "|" + layTrack.clientWidth + "|" + layTrack.style.height + "|" + isDark() : "none";
      if (key === LAY.envKey) return;
      LAY.envKey = key;
      const dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(layTrack.clientWidth * dpr)), hh = Math.max(1, Math.round(layTrack.clientHeight * dpr));
      layCanvas.width = w; layCanvas.height = hh;
      const ctx = layCanvas.getContext("2d");
      ctx.clearRect(0, 0, w, hh);
      if (!ok) return;
      const env = SND.env, total = SND.pcm.length / AFX.SR, L = LAY.L || total;
      ctx.fillStyle = getComputedStyle(layTrack).getPropertyValue("--wave").trim() || "#54656f";
      let top = 0;
      for (const v of env) top = Math.max(top, v);
      if (!(top > 0)) return;
      const bw = Math.max(1, Math.round(2 * dpr));
      for (let x = 0; x < w; x += bw + 1) {
        const t = (x / w) * L;
        const v = env[Math.min(env.length - 1, Math.floor(t * 30))] / top;
        const bh = Math.max(1, Math.sqrt(v) * (hh - 4));
        ctx.fillRect(x, (hh - bh) / 2, bw, bh);
      }
    }
    // Where the sound being played is, on the timeline.
    function layHeadKick() { if (!LAY.raf) LAY.raf = requestAnimationFrame(layHeadTick); }
    function layHeadTick() {
      LAY.raf = 0;
      const on = AU.src && AU.ctx && (AU.kind === "sound" || AU.kind === "preview") && layBox.style.display !== "none" && LAY.L > 0;
      if (!on) { layHead.style.display = "none"; return; }
      let t = Math.max(0, AU.ctx.currentTime - AU.t0);
      t = AU.loopLen ? t % AU.loopLen : t + (AU.off || 0);
      layHead.style.display = t <= LAY.L ? "" : "none";
      layHead.style.left = (Math.min(t, LAY.L) / LAY.L) * 100 + "%";
      LAY.raf = requestAnimationFrame(layHeadTick);
    }

    // Tap the line to put the marker; tap a sound to select it; drag a sound to move it (it snaps to the start,
    // the marker and the other sounds' ends).
    layTrack.addEventListener("pointerdown", (ev) => {
      if (!(LAY.L > 0) || G.busy) return;
      const r = layTrack.getBoundingClientRect();
      const el = ev.target.closest && ev.target.closest(".lclip");
      const x = el ? layerById(el.dataset.id) : null;
      LAY.drag = { id: x ? x.id : null, x0: ev.clientX, at0: x ? x.at : 0, W: r.width, left: r.left, moved: false };
      try { layTrack.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      if (x) { LAY.sel = x.id; if (LAY.adding) setAdding(null); }
      else { LAY.sel = null; LAY.cursor = r2(clampAt(((ev.clientX - r.left) / r.width) * LAY.L)); }
      drawLayers();
      refreshLayerUi();
    });
    layTrack.addEventListener("pointermove", (ev) => {
      const d = LAY.drag;
      if (!d) return;
      const dx = ev.clientX - d.x0;
      if (!d.moved && Math.abs(dx) < 6) return;
      d.moved = true;
      if (d.id) {
        const x = layerById(d.id);
        if (!x) return;
        let at = clampAt(d.at0 + (dx / d.W) * LAY.L);
        const snapT = (10 / d.W) * LAY.L;
        const marks = [0, LAY.cursor, ...S.layers.filter((y) => y !== x).map((y) => y.at + y.len)];
        let snapped = null;
        for (const m of marks) if (Math.abs(at - m) < snapT) { at = m; snapped = m; break; }
        if (snapped !== null && d.snapped !== snapped) buzz("tick");
        d.snapped = snapped;
        x.at = r2(clampAt(at));
      } else LAY.cursor = r2(clampAt(((ev.clientX - d.left) / d.W) * LAY.L));
      drawLayers();
      refreshLayerUi();
    });
    const layUp = () => { if (LAY.drag) { LAY.drag = null; refresh(); } };
    layTrack.addEventListener("pointerup", layUp);
    layTrack.addEventListener("pointercancel", layUp);

    // Adding: from a file, a recording or the sound search (the same boxes as the background, moved here).
    const srcHome = { box: null };
    function placeAddBoxes() {
      if (!srcHome.box) srcHome.box = searchBox.parentNode;
      const want = LAY.adding === "search" ? searchBox : LAY.adding === "mic" ? recBox : null;
      for (const b of [searchBox, recBox]) {
        if (b === want) { if (b.parentNode !== layAddBox) layAddBox.append(b); }
        else if (b.parentNode !== srcHome.box) srcHome.box.append(b);
      }
      recInfo.textContent = R.mr ? recInfo.textContent : LAY.adding === "mic" ? T("Tap REC and make the sound. Silence at the start and end is left out.") : T("Tap to start recording. Tap again to stop.");
    }
    function setAdding(m) {
      if (R.mr && R.target != null && m !== "mic") stopRecording(true);
      LAY.adding = m;
      LAY.msg = "";
      if (m) LAY.sel = null;
      placeAddBoxes();
      if (m === "search") firstSearch();
      refresh();
    }
    layAddBtn.addEventListener("click", () => setAdding("choose"));
    layCancel.addEventListener("click", () => setAdding(null));
    layFileBtn.addEventListener("click", () => { setAdding("choose"); layInput.value = ""; layInput.click(); });
    layMicBtn.addEventListener("click", () => setAdding("mic"));
    layWebBtn.addEventListener("click", () => setAdding("search"));
    layInput.addEventListener("change", () => {
      const f = layInput.files && layInput.files[0];
      layInput.value = ""; // the same file can be added again
      if (f) addLayer(f, LAY.cursor);
    });

    async function addLayer(file, at, o = {}) {
      if (S.layers.length >= MAX_LAYERS) { LAY.msg = T("You can add up to {0} extra sounds.", MAX_LAYERS); LAY.warn = true; refresh(); return; }
      LAY.msg = T("Reading ") + file.name + "…"; LAY.warn = false;
      await run("layer", async () => {
        try {
          if (!o.own) file = await ownCopy(file);
          const a = await WAAS.probeAudio(file);
          if (a.peakMax < 0.001) throw new Error(T("it seems to be silent"));
          // Leave out silence at the start and end (recordings and downloaded sounds often have some).
          const n = a.peaks.length, per = a.duration / n, thr = Math.max(0.004, a.peakMax * 0.03);
          let i0 = 0, i1 = n - 1;
          while (i0 < n - 1 && a.peaks[i0] < thr) i0++;
          while (i1 > i0 && a.peaks[i1] < thr) i1--;
          const start = Math.max(0, i0 * per - 0.02), end = Math.min(a.duration, (i1 + 1) * per + 0.05);
          const x = { id: "l" + Date.now().toString(36) + (++LAY.seq), file, name: layName(file), at: r2(clampAt(at)), start: r3(start), len: r3(Math.max(0.05, end - start)), vol: 1 };
          S.layers.push(x);
          LAY.sel = x.id;
          LAY.adding = null;
          LAY.msg = "";
          // Next one goes right after it, which is what you usually want for a sequence of sounds.
          LAY.cursor = r2(clampAt(x.at + Math.min(x.len, LAY.L)));
          placeAddBoxes();
          log("info", "ui:layer-add", { at: x.at, len: x.len, trimmed: +(a.duration - x.len).toFixed(2), type: file.type, bytes: file.size });
        } catch (e) {
          log("warn", "ui:layer-error", e);
          LAY.msg = T("Could not add it: ") + friendly(e); LAY.warn = true;
        }
      });
    }
    const selLayer = () => layerById(LAY.sel);
    const nudge = (d) => { const x = selLayer(); if (x) { x.at = r2(clampAt(x.at + d)); refresh(); } };
    lsEarlier.addEventListener("click", () => nudge(-STEP));
    lsLater.addEventListener("click", () => nudge(STEP));
    lsToMarker.addEventListener("click", () => { const x = selLayer(); if (x) { x.at = r2(clampAt(LAY.cursor)); refresh(); } });
    lsClose.addEventListener("click", () => { LAY.sel = null; refresh(); });
    lsRemove.addEventListener("click", () => {
      const x = selLayer();
      if (!x) return;
      noteNow();
      S.layers = S.layers.filter((y) => y !== x);
      LAY.sel = null;
      ptoast(T("Sound removed"), true);
      refresh();
    });
    lsVol.addEventListener("input", () => { const x = selLayer(); if (x) { x.vol = +lsVol.value / 100; refresh(); } });
    bgVolIn.addEventListener("input", () => { S.bgVol = +bgVolIn.value / 100; refresh(); });
    // Plays the whole sticker sound from just before the selected sound.
    lsHear.addEventListener("click", async () => {
      const x = selLayer();
      if (!x) return;
      vTrim.stop(); aTrim.stop(); stopAll();
      const tok = ++SP.tok;
      SP.starting = true;
      lsHear.textContent = "…";
      const snd = await sound();
      SP.starting = false;
      lab(lsHear, "play", T("Hear it"));
      if (tok !== SP.tok || !snd || !snd.pcm) return;
      const off = Math.max(0, x.at - 0.4);
      playPcm(snd.pcm.subarray(Math.min(snd.pcm.length - 1, Math.round(off * AFX.SR))), "sound", snd.key);
      AU.off = off;
    });

    function refreshLayerUi() {
      const busy = G.busy, x = selLayer(), L = LAY.L;
      const nOut = S.layers.filter((y) => y.at >= L - 0.01).length;
      layIntro.textContent = S.layers.length ? "" : T("Add short sounds on top of the background, each at its own moment: a boom on the punchline, a laugh at the end.");
      layIntro.style.display = layIntro.textContent ? "" : "none";
      layHelp.textContent = LAY.msg || (nOut ? (nOut === 1 ? T("One sound starts after the sticker's sound ends and won't be heard. Drag it back, or make the background longer.") : T("{0} sounds start after the sticker's sound ends and won't be heard. Drag them back, or make the background longer.", nOut))
        : S.layers.length ? T("Tap a sound to change it, or drag it to move it. Tap the line to move the marker.") : T("Tap the line to choose the moment, then add a sound there."));
      layHelp.className = (LAY.msg && LAY.warn) || nOut ? "note" : "muted";
      layHelp.style.marginTop = "6px";
      layAddRow.style.display = LAY.adding || x ? "none" : "";
      lab(layAddBtn, "plus", T("Add a sound at {0}", fmtT(Math.min(LAY.cursor, L))));
      layAddBtn.disabled = busy || S.layers.length >= MAX_LAYERS;
      layFrom.style.display = LAY.adding ? "" : "none";
      layFromTxt.textContent = T("Add a sound at {0} from", fmtT(Math.min(LAY.cursor, L)));
      layMicBtn.classList.toggle("on", LAY.adding === "mic");
      layWebBtn.classList.toggle("on", LAY.adding === "search");
      layFileBtn.disabled = layWebBtn.disabled = busy;
      layMicBtn.disabled = busy && !R.mr;
      laySelBox.style.display = x && !LAY.adding ? "" : "none";
      if (x) {
        lsName.textContent = `${x.name} · ${fmtT(x.len)}`;
        lsAt.textContent = fmtT(x.at);
        lsEarlier.disabled = busy || x.at <= 0;
        lsLater.disabled = busy || x.at >= L - 0.05;
        lsToMarker.style.visibility = Math.abs(x.at - LAY.cursor) > 0.005 ? "" : "hidden";
        if (+lsVol.value !== Math.round(x.vol * 100)) lsVol.value = String(Math.round(x.vol * 100));
        lsVol.style.setProperty("--p", (+lsVol.value / 200) * 100 + "%");
        lsVolVal.textContent = Math.round(x.vol * 100) + "%";
        lsHear.disabled = lsRemove.disabled = busy;
        lsNote.textContent = x.at + x.len > L + 0.01 ? T("The sticker's sound ends {0} into it: the rest is cut.", fmtT(Math.max(0, L - x.at))) : "";
        lsNote.style.display = lsNote.textContent ? "" : "none";
      }
      bgVolBox.style.display = S.layers.length ? "" : "none";
      if (+bgVolIn.value !== Math.round(S.bgVol * 100)) bgVolIn.value = String(Math.round(S.bgVol * 100));
      bgVolIn.style.setProperty("--p", +bgVolIn.value + "%");
      bgVolVal.textContent = Math.round(S.bgVol * 100) + "%";
    }
    function refreshLayers(p) {
      const ok = !p.missing && !p.silent;
      layBox.style.display = ok ? "" : "none";
      if (!ok) { if (LAY.adding) { LAY.adding = null; placeAddBoxes(); } return; }
      LAY.L = p.audio.dur;
      LAY.cursor = Math.min(LAY.cursor, r2(clampAt(LAY.cursor)));
      if (LAY.sel && !selLayer()) LAY.sel = null;
      layEnd.textContent = fmtT(LAY.L);
      refreshLayerUi();
      requestAnimationFrame(drawLayers);
    }

    const soundSection = h("section", { style: "display:none" }, h("h2", null, h("span", { class: "n" }, "2"), T("Sound")),
      h("div", { class: "seg srcseg" }, ownBtn, fileBtn, micBtn, webBtn, noneBtn),
      h("div", { style: "margin-top:12px" }, ownNote, searchBox, recBox),
      h("div", { class: "fileui0" }), silentBox, sfxBox, layBox, soundSummary, audInput);
    // Without a sound yet, the file picker shows right under the buttons; once there is one, it lives in «Trim».
    const fileTop = soundSection.querySelector(".fileui0");
    const fileUi = sPanes.trim.querySelector(".fileui");
    const placeFileUi = (inTabs) => {
      const target = inTabs ? sPanes.trim : fileTop;
      if (fileUi.parentNode !== target) target.append(fileUi);
    };

    // «▶» in Sound: plays the sticker's sound once, with every effect (rendered like the sticker).
    const SP = { tok: 0, starting: false };
    function soundBtn() {
      layHeadKick();
      const on = AU.kind === "sound";
      if (sndPlay.dataset.st !== (SP.starting ? "w" : on ? "p" : "s")) { sndPlay.dataset.st = SP.starting ? "w" : on ? "p" : "s"; if (SP.starting) sndPlay.textContent = "…"; else lab(sndPlay, on ? "stop" : "play"); }
    }
    sndPlay.addEventListener("click", async () => {
      if (AU.kind === "sound" || SP.starting) { SP.tok++; SP.starting = false; stopPcm(); return; }
      vTrim.stop(); aTrim.stop(); stopAll();
      const tok = ++SP.tok;
      SP.starting = true;
      soundBtn();
      const snd = await sound();
      if (tok !== SP.tok) return;
      SP.starting = false;
      if (snd && snd.pcm) playPcm(snd.pcm, "sound", snd.key);
      soundBtn();
    });

    const setMode = (m) => {
      if (LAY.adding) setAdding(null);
      if (S.audioMode === "mic" && m !== "mic") stopRecording(true);
      if (m !== "search") ytPause();
      S.audioMode = m;
      if (m !== "own" && S.audioFile && S.audioFileFrom !== m) { /* keep the file: lets the user switch tabs freely */ }
      vTrim.setMuted(m !== "own");
      refresh();
    };
    ownBtn.addEventListener("click", () => setMode("own"));
    fileBtn.addEventListener("click", () => setMode("file"));
    micBtn.addEventListener("click", () => setMode("mic"));
    webBtn.addEventListener("click", () => { setMode("search"); firstSearch(); });
    noneBtn.addEventListener("click", () => setMode("none"));
    audPick.addEventListener("click", () => audInput.click());
    audInput.addEventListener("change", () => {
      const f = audInput.files && audInput.files[0];
      audInput.value = "";
      if (f) setAudioFile(f, "file");
    });
    aTrim.onChange(refresh);

    // "Match picture length": the sound clip becomes exactly as long as the picture (video clip or GIF),
    // starting where it starts now (or earlier if the sound ends too soon).
    // Length of the picture as it will play (speed and boomerang included).
    const pictureLen = () => {
      const v = S.visual;
      if (!v) return 0;
      if (v.kind === "video") return FX.displayLen(vTrim.len, fxNow());
      if (v.kind === "gif") return FX.displayLen(v.info.duration || 0, fxNow());
      return 0;
    };
    // Seconds of sound played per second of source (speed, boomerang, overlapping copies).
    const soundStretch = () => AFX.unitPerSource(S.afx, null) || 1;
    matchBtn.addEventListener("click", () => {
      const L = pictureLen() / soundStretch();
      if (!L || !aTrim.loaded) return;
      if (aTrim.dur - aTrim.start >= L - 1e-3) aTrim.setRange(aTrim.start, aTrim.start + L);
      else if (aTrim.dur >= L) aTrim.setRange(aTrim.dur - L, aTrim.dur);
      else aTrim.setRange(0, aTrim.dur);
      log("info", "ui:match-length", { picture: +L.toFixed(3), sound: +aTrim.len.toFixed(3) });
      refresh();
    });

    // ---------------------------------------------------------------- online meme sounds (MyInstants)
    // The page cannot call myinstants.com itself (no CORS, WhatsApp's CSP): the Android app does the
    // requests and answers asynchronously through WAAS.net._done().
    const NET = (WAAS.net = WAAS.net || { n: 0, pending: new Map() });
    NET._done = (id, ok, payload) => {
      const p = NET.pending.get(id);
      if (!p) return;
      NET.pending.delete(id);
      clearTimeout(p.timer);
      if (ok) p.resolve(payload); else p.reject(new Error(payload || T("Network error")));
    };
    // Long jobs (the cut-out) tell how they are going.
    NET._progress = (id, text) => {
      const p = NET.pending.get(id);
      if (!p) return;
      if (p.onProgress) try { p.onProgress(text); } catch (e) { /* ignore */ }
    };
    const netCall = (method, url, timeoutMs = 30000, onProgress = null) => new Promise((resolve, reject) => {
      const A = bridge();
      if (!A || typeof A[method] !== "function") return reject(new Error(T("This only works inside the Android app")));
      const id = "n" + ++NET.n;
      const timer = setTimeout(() => { NET.pending.delete(id); reject(new Error(T("No answer from the app"))); }, timeoutMs);
      NET.pending.set(id, { resolve, reject, timer, onProgress });
      try { A[method](id, url); } catch (e) { clearTimeout(timer); NET.pending.delete(id); reject(e); }
    });
    // The sounds come from myinstants.com's own search and trending pages, the ones anyone sees in a browser (its
    // API asks for a key since December 2026). The panel can't parse HTML (Trusted Types), so parseSounds picks
    // the sounds out of the page's text.
    const SITE = "https://www.myinstants.com";
    const soundsUrl = (q, page) => (q ? SITE + "/en/search/?name=" + encodeURIComponent(q) + (page > 1 ? "&page=" + page : "")
      : SITE + "/en/index/" + (WAAS.i18n.lang === "es" ? "es" : "us") + "/" + (page > 1 ? "?page=" + page : ""));
    const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    const htmlText = (t) => t.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e) => {
      if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m;
      const n = /x/i.test(e[1]) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }).replace(/\s+/g, " ").trim();
    // [{name, sound, color}] from a page of sounds: each «instant» has play('/media/sounds/…'), its name and colour.
    function parseSounds(html) {
      const out = [], seen = new Set();
      const add = (path, name, color) => {
        const sound = SITE + path;
        if (seen.has(sound)) return;
        seen.add(sound);
        out.push({ name: htmlText(name || ""), sound, color: color || "" });
      };
      for (const b of html.split(/<div class="instant"[^>]*>/).slice(1)) {
        const m = /play\(\s*'(\/media\/sounds\/[^'"\s<>]+)'/.exec(b);
        if (!m) continue;
        const nm = /class="instant-link[^"]*"[^>]*>([^<]*)</.exec(b) || /title="Play ([^"]*) sound"/.exec(b);
        const col = /background-color:\s*#([0-9a-f]{6})/i.exec(b);
        add(m[1], nm && nm[1], col && col[1]);
      }
      // If the page changed its layout: any play button on it.
      if (!out.length) for (const m of html.matchAll(/play\(\s*'(\/media\/sounds\/[^'"\s<>]+)'[^>]*?title="Play ([^"]*) sound"/g)) add(m[1], m[2]);
      return out;
    }
    const SR = { q: "", page: 0, next: false, loading: false, loaded: false, items: [], selected: null, files: new Map(), playing: null };
    const preview = h("audio", { preload: "auto" });
    preview.addEventListener("ended", () => { if (SR.playing) { lab(SR.playing, "play"); SR.playing = null; } });

    async function soundFile(item) {
      if (SR.files.has(item.sound)) return SR.files.get(item.sound);
      const info = JSON.parse(await netCall("soundDownload", item.sound, 60000));
      const r = await fetch(info.url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      const name = (String(item.name || "sound").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) || "sound") + ".mp3";
      const f = new File([blob], name, { type: info.type || blob.type || "audio/mpeg" });
      SR.files.set(item.sound, f);
      return f;
    }

    function renderResult(item) {
      const play = h("button", { class: "play", title: T("Listen"), "aria-label": T("Listen") }, ic("play"));
      const use = h("button", { class: "use", textContent: T("Use") });
      const row = h("div", { class: "res" + (SR.selected === item.sound ? " sel" : "") },
        h("span", { class: "dot", style: "background:#" + (/^[0-9a-f]{6}$/i.test(item.color || "") ? item.color : "00a884") }),
        play, h("span", { class: "name", textContent: item.name || T("(no name)") }), use);
      play.addEventListener("click", async () => {
        if (SR.playing === play) { preview.pause(); lab(play, "play"); SR.playing = null; return; }
        if (SR.playing) lab(SR.playing, "play");
        SR.playing = play;
        play.textContent = "…";
        try {
          const f = await soundFile(item);
          if (SR.playing !== play) return;
          if (preview._url) URL.revokeObjectURL(preview._url);
          preview._url = URL.createObjectURL(f);
          preview.src = preview._url;
          await preview.play();
          lab(play, "stop");
        } catch (e) {
          lab(play, "play");
          SR.playing = null;
          searchInfo.textContent = T("Could not play it: ") + e.message;
        }
      });
      use.addEventListener("click", async () => {
        use.disabled = true;
        use.textContent = "…";
        try {
          preview.pause();
          const f = await soundFile(item);
          if (LAY.adding === "search") await addLayer(f, LAY.cursor);
          else {
            SR.selected = item.sound;
            results.querySelectorAll(".res.sel").forEach((x) => x.classList.remove("sel"));
            row.classList.add("sel");
            await setAudioFile(f, "search");
          }
        } catch (e) {
          searchInfo.textContent = T("Could not get it: ") + e.message;
        }
        use.disabled = false;
        use.textContent = T("Use");
      });
      return row;
    }

    async function runSearch(q, more) {
      if (SR.loading) return;
      SR.loading = true;
      if (!more) { SR.q = q; SR.page = 0; SR.items = []; results.textContent = ""; }
      searchInfo.textContent = more ? T("Loading more…") : q ? T("Searching «{0}»…", q) : T("Loading popular sounds…");
      moreBtn.style.display = "none";
      try {
        const page = SR.page + 1;
        // An empty answer: the site has nothing (more) for it.
        const html = await netCall("soundsPage", soundsUrl(SR.q, page));
        const items = parseSounds(html).filter((r) => !SR.items.some((x) => x.sound === r.sound));
        if (html && !items.length && page === 1) log("warn", "ui:sound-search-page", { q: SR.q, bytes: html.length, instants: (html.match(/class="instant"/g) || []).length });
        SR.page = page;
        // Full pages hold about 36 sounds; a short one is the last.
        SR.next = items.length >= 24;
        SR.items.push(...items);
        items.forEach((it) => results.append(renderResult(it)));
        SR.loaded = true;
        searchInfo.textContent = !SR.items.length ? (html && !SR.q ? T("No sounds came back. Try a search, or try again later.") : T("Nothing found for «{0}»", SR.q))
          : !SR.q ? T("Popular sounds")
          : SR.next ? T("Sounds for «{0}»", SR.q)
          : T("{0} results for «{1}»", SR.items.length, SR.q);
        moreBtn.style.display = SR.next && !ytOn() ? "" : "none";
        log("info", "ui:sound-search", { q: SR.q, page, results: items.length });
      } catch (e) {
        const code = /^HTTP (\d+)$/.exec(e.message || "");
        searchInfo.textContent = code ? T("The sound site didn't answer (error {0}). Try again in a moment.", code[1]) : T("Search failed: ") + e.message;
        log("warn", "ui:sound-search-error", e);
      }
      SR.loading = false;
    }
    // What shows before searching anything.
    const firstSearch = () => { if (ytOn()) { if (YT.q == null) ytSearch(""); } else if (!SR.loaded && !SR.loading) runSearch(""); };
    qBtn.addEventListener("click", () => { qInput.blur(); goSearch(); });
    qInput.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); qInput.blur(); goSearch(); } });
    moreBtn.addEventListener("click", () => runSearch(SR.q, true));

    // ---------------------------------------------------------------- YouTube (in the same search)
    // Search or paste a link, tap a video to hear it right there, slide to the moment and «Use from 0:42».
    // The section around that moment (up to a minute) goes to the sound trimmer below, starting there.
    const YT_BEFORE = 15, YT_AFTER = 45, YT_LENS = [1, 2, 3, 5, 10];
    const canYt = () => { const A = bridge(); return !!(A && typeof A.youtube === "function" && WAAS.youtube); };
    let ytInst = null;
    const youtube = () => ytInst || (ytInst = WAAS.youtube.create({ call: (...a) => netCall(...a) }));
    const ytAudio = h("audio", { preload: "auto" });
    const mmss = (t) => { t = Math.max(0, Math.floor(t)); const s = String(t % 60).padStart(2, "0"), m = Math.floor(t / 60); return m < 60 ? m + ":" + s : Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0") + ":" + s; };
    const ytOn = () => YT.site === "youtube" && canYt();
    function ytPause() { YT.want = false; ytAudio.pause(); }
    function ytCloseItem() {
      YT.tok++;
      ytPause();
      if (YT.pl) YT.pl.close();
      Object.assign(YT, { sel: null, tr: null, pl: null, pos: 0, opening: false, taking: false, err: "" });
    }
    // The player under the chosen video.
    const ytPlay = h("button", { class: "play" });
    const ytSeek = slider(0, 100, 0.1);
    ytSeek.setAttribute("aria-label", T("Where in the video"));
    const ytTime = h("span", { class: "yttime" });
    const ytUse = h("button", { class: "big" });
    const ytNote = h("div", { class: "muted" });
    const ytLenBtns = YT_LENS.map((n) => ({ n, b: h("button", { onclick: () => { YT.len = n; ytRefresh(); } }, n + " s") }));
    const ytLenBox = h("div", null, h("label", { class: "f", style: "margin-top:8px" }, T("How much of it")), h("div", { class: "seg" }, ytLenBtns.map((x) => x.b)));
    const ytBox = h("div", { class: "ytp" }, h("div", { class: "row nowrap", style: "margin-top:0" }, ytPlay, ytSeek, ytTime), ytLenBox, ytUse, ytNote);
    function ytRefresh() {
      const on = ytOn(), it = YT.sel;
      siteSeg.style.display = canYt() ? "" : "none";
      for (const x of siteBtns) x.b.classList.toggle("on", (x.id === "youtube") === on);
      qInput.placeholder = on ? T("Search YouTube, or paste a link") : T("Meme sounds: bruh, vine boom…");
      searchInfo.style.display = results.style.display = on ? "none" : "";
      moreBtn.style.display = !on && SR.next && !SR.loading ? "" : "none";
      ytInfo.style.display = on ? "" : "none";
      ytResults.style.display = on && YT.items.length ? "" : "none";
      ytMore.style.display = on && YT.next && !YT.loading ? "" : "none";
      webTip.style.display = on ? "none" : "";
      ytTip.style.display = on ? "" : "none";
      for (const r of YT.rows) r.row.classList.toggle("sel", r.it === it);
      if (!it) return;
      const dur = YT.tr ? YT.tr.dur : it.dur || 0, playing = YT.want;
      ytPlay.replaceChildren(YT.opening || (playing && ytAudio.readyState < 3 && !ytAudio.ended) ? "…" : ic(playing ? "pause" : "play"));
      ytPlay.title = playing ? T("Pause") : T("Listen"); ytPlay.setAttribute("aria-label", ytPlay.title);
      ytPlay.disabled = YT.opening || !YT.tr;
      ytSeek.max = String(Math.max(1, dur));
      ytSeek.disabled = !YT.tr;
      setSlider(ytSeek, YT.pos);
      ytTime.textContent = mmss(YT.pos) + " / " + mmss(dur);
      const layer = LAY.adding === "search";
      ytLenBox.style.display = layer ? "" : "none";
      for (const x of ytLenBtns) x.b.classList.toggle("on", x.n === YT.len);
      ytUse.disabled = !YT.tr || YT.taking || G.busy;
      ytUse.textContent = YT.taking ? T("Getting the sound…") : YT.pos >= 1 ? T("Use from {0}", mmss(YT.pos)) : T("Use this sound");
      ytNote.textContent = YT.err || (YT.opening ? T("Opening the video…") : layer ? T("Listen or slide to the moment you want, choose how much of it, and add it.")
        : T("Listen or slide to the moment you want and tap the button. Then you choose the exact part below, with some room before and after."));
      ytNote.classList.toggle("err", !!YT.err);
    }
    function ytSetPos(t) {
      YT.pos = clamp(t, 0, Math.max(0, (YT.tr ? YT.tr.dur : 0) - 0.2));
      if (YT.pl) ytAudio.currentTime = YT.pos;
      ytRefresh();
    }
    async function ytStart() {
      if (!YT.tr) return;
      stopAll(); vTrim.stop(); aTrim.stop(); preview.pause();
      YT.want = true; YT.err = "";
      if (!YT.pl) {
        const tok = YT.tok;
        YT.pl = youtube().player(YT.tr, ytAudio, (e) => {
          if (tok !== YT.tok) return;
          log("warn", "yt:player", String(e.message || e));
          YT.want = false; YT.pl.close(); YT.pl = null;
          YT.err = T("Could not play it: ") + friendly(e);
          ytRefresh();
        });
        ytAudio.currentTime = YT.pos;
      } else if (ytAudio.ended) ytSetPos(0);
      ytRefresh();
      try { await ytAudio.play(); } catch (e) { if (e.name !== "AbortError" && YT.want) { YT.want = false; log("warn", "yt:play", String(e)); } }
      ytRefresh();
    }
    ytPlay.addEventListener("click", () => { if (YT.want) { ytPause(); ytRefresh(); } else ytStart(); });
    ytSeek.addEventListener("input", () => { YT.pos = +ytSeek.value; YT.sliding = true; ytTime.textContent = mmss(YT.pos) + " / " + mmss(YT.tr ? YT.tr.dur : 0); ytSeek.style.setProperty("--p", (YT.pos / +ytSeek.max) * 100 + "%"); });
    // Letting go of the slider plays from there.
    ytSeek.addEventListener("change", () => { YT.sliding = false; ytSetPos(+ytSeek.value); if (!YT.want) ytStart(); });
    ytAudio.addEventListener("timeupdate", () => { if (YT.pl && YT.want && !YT.sliding && !ytAudio.seeking) { YT.pos = ytAudio.currentTime; ytRefresh(); } });
    for (const k of ["playing", "waiting", "canplay"]) ytAudio.addEventListener(k, () => ytRefresh());
    ytAudio.addEventListener("ended", () => { YT.want = false; YT.pos = 0; ytRefresh(); });
    // Opens a video under its row, playing. use: take its sound straight away.
    async function ytPick(it, o = {}) {
      if (YT.sel === it && !YT.err) { if (o.use) return ytTake(); if (YT.want) { ytPause(); ytRefresh(); } else ytStart(); return; }
      ytCloseItem();
      const tok = YT.tok, r = YT.rows.find((x) => x.it === it);
      YT.sel = it; YT.opening = true; YT.pos = o.t || 0;
      if (r) r.row.append(ytBox);
      ytRefresh();
      try {
        const tr = await youtube().open(it.id);
        if (tok !== YT.tok) return;
        YT.tr = tr; YT.opening = false;
        YT.pos = Math.min(YT.pos, Math.max(0, tr.dur - 1));
        if (!it.title) { it.title = tr.title; it.by = tr.by; it.dur = tr.dur; if (r) r.label(); }
        ytRefresh();
        if (o.use) ytTake(); else ytStart();
      } catch (e) {
        if (tok !== YT.tok) return;
        YT.opening = false;
        YT.err = ytWhy(e);
        log("warn", "yt:open-error", { id: it.id, why: String(e.message || e) });
        ytRefresh();
      }
    }
    const ytWhy = (e) => { const m = /^HTTP (\d+)$/.exec(e.message || ""); return m ? T("YouTube didn't answer (error {0}). Try again in a moment.", m[1]) : friendly(e); };
    async function ytTake() {
      const tr = YT.tr, tok = YT.tok, pos = YT.pos;
      if (!tr || YT.taking || G.busy) return;
      ytPause();
      YT.taking = true; YT.err = "";
      ytRefresh();
      try {
        const layer = LAY.adding === "search";
        const a = layer ? pos : tr.dur <= YT_BEFORE + YT_AFTER ? 0 : Math.max(0, pos - YT_BEFORE), b = layer ? pos + YT.len : tr.dur <= YT_BEFORE + YT_AFTER ? tr.dur : pos + YT_AFTER;
        const s = await youtube().section(tr, a, b);
        if (tok !== YT.tok) return;
        YT.taking = false;
        if (layer) { await addLayer(s.file, LAY.cursor); ytRefresh(); return; }
        await setAudioFile(s.file, "search", { own: true });
        if (S.audioFile !== s.file) throw new Error(T("The sound of this video can't be read. Try another one."));
        const start = pos - s.a;
        aTrim.setRange(start, Math.min(aTrim.dur, start + (tr.dur <= 30 && pos < 0.5 ? 30 : DEFAULT_LEN)));
        ptoast(T("Sound added. Choose the exact part here."));
        refresh();
        requestAnimationFrame(() => aTrim.el.scrollIntoView({ behavior: "smooth", block: "center" }));
      } catch (e) {
        if (tok !== YT.tok) return;
        YT.err = T("Could not get it: ") + ytWhy(e);
        log("warn", "yt:take-error", String(e.message || e));
      }
      YT.taking = false;
      ytRefresh();
    }
    ytUse.addEventListener("click", ytTake);
    function ytRow(it) {
      const img = h("img", { alt: "", loading: "lazy", src: "/__waas_shared__/yt/" + it.id + ".jpg" });
      img.addEventListener("error", () => { img.style.visibility = "hidden"; });
      const badge = h("span", { class: "badge" }), name = h("span", { class: "t" }), by = h("small");
      const open = h("button", { class: "ytopen" }, h("span", { class: "thumb" }, img, badge), h("span", { class: "tx" }, name, by));
      const use = h("button", { class: "use", textContent: T("Use") });
      const row = h("div", { class: "res yt" }, open, use);
      const label = () => { name.textContent = it.title || T("YouTube video"); by.textContent = it.by || ""; badge.textContent = it.dur ? mmss(it.dur) : ""; badge.style.display = it.dur ? "" : "none"; };
      label();
      open.addEventListener("click", () => ytPick(it));
      use.addEventListener("click", () => ytPick(it, { use: true }));
      return { it, row, label };
    }
    function ytList(items) {
      for (const it of items) { YT.items.push(it); const r = ytRow(it); YT.rows.push(r); ytResults.append(r.row); }
    }
    function ytClear() { ytCloseItem(); YT.items = []; YT.rows = []; YT.next = null; ytResults.replaceChildren(); }
    async function ytSearch(q, more) {
      const lk = !more && WAAS.youtube.link(q);
      if (lk) {
        YT.find++; YT.loading = false;
        ytClear(); YT.q = q; ytInfo.textContent = "";
        const it = { id: lk.id, title: "", by: "", dur: 0 };
        ytList([it]);
        ytPick(it, { t: lk.t });
        return;
      }
      if (more && YT.loading) return;
      const n = ++YT.find;
      if (!more) { ytClear(); YT.q = q; }
      if (!q) { YT.loading = false; ytInfo.textContent = T("Search for a video, or paste its link."); ytRefresh(); return; }
      YT.loading = true;
      ytInfo.textContent = more ? T("Loading more…") : T("Searching «{0}»…", q);
      ytRefresh();
      try {
        const r = await youtube().search(q, more ? YT.next : null);
        if (n !== YT.find) return;
        const items = r.items.filter((x) => !YT.items.some((y) => y.id === x.id));
        ytList(items);
        YT.next = items.length ? r.next : null;
        ytInfo.textContent = YT.items.length ? T("Tap a video to listen.") : T("Nothing found for «{0}»", q);
        log(r.any ? "info" : "warn", "yt:search", { q, results: items.length, any: r.any });
      } catch (e) {
        if (n !== YT.find) return;
        ytInfo.textContent = ytWhy(e);
        log("warn", "yt:search-error", String(e.message || e));
      }
      YT.loading = false;
      ytRefresh();
    }
    ytMore.addEventListener("click", () => ytSearch(YT.q, true));
    function setSite(id, q) {
      if (id !== YT.site) { YT.site = id; store.set("waas-sound-site", id); if (id !== "youtube") ytPause(); else preview.pause(); }
      if (ytOn()) { if (q !== YT.q) ytSearch(q); } else if (q !== SR.q || !SR.loaded) runSearch(q);
      ytRefresh();
    }
    // The search box: on the site chosen above it. A pasted YouTube link opens by itself, on either.
    function goSearch() {
      const q = qInput.value.trim();
      if (canYt() && WAAS.youtube.link(q)) { YT.site = "youtube"; store.set("waas-sound-site", "youtube"); }
      if (ytOn()) ytSearch(q); else runSearch(q);
    }
    qInput.addEventListener("input", () => {
      const lk = canYt() && WAAS.youtube.link(qInput.value);
      if (!lk) { YT.linked = ""; return; }
      if (YT.linked === lk.id) return;
      YT.linked = lk.id;
      qInput.blur();
      goSearch();
    });
    refreshers.add(ytRefresh);

    async function setAudioFile(file, from, o = {}) {
      await run("audio", async () => {
        if (!file) { S.audioFile = null; aTrim.clear(); audInfo.textContent = ""; return; }
        audInfo.textContent = T("Reading ") + file.name + "…";
        if (!o.own) try { file = await ownCopy(file); } catch (e) { audInfo.textContent = e.message; log("error", "ui:audio-copy", e); return; }
        try {
          const a = await WAAS.probeAudio(file);
          S.audioFile = file;
          S.audioFileFrom = from;
          S.audioMode = from;
          S.stab = "trim";
          aTrim.load(file, { duration: a.duration, peaks: a.peaks, peakMax: a.peakMax, len: from === "file" ? DEFAULT_LEN : Math.min(a.duration, 30) });
          audInfo.textContent = `${file.name} · ${fmtT(a.duration)}${a.peakMax < 0.001 ? " · seems silent" : ""}`;
          vTrim.setMuted(true);
          log("info", "ui:audio", { from, type: file.type, bytes: file.size, duration: a.duration, peak: +a.peakMax.toFixed(4) });
        } catch (e) {
          log("error", "ui:audio-error", e);
          audInfo.textContent = T("Could not read it: ") + e.message;
          S.audioFile = null;
          aTrim.clear();
        }
      });
    }

    // Mic recording (MediaRecorder -> webm/opus file, then trimmed like any audio file).
    const R = { mr: null, stream: null, chunks: [], t0: 0, timer: null };
    function stopRecording(discard) {
      if (!R.mr) return;
      R.discard = !!discard;
      try { R.mr.stop(); } catch (e) { /* already stopped */ }
    }
    recBtn.addEventListener("click", async () => {
      if (R.mr) { stopRecording(false); return; }
      try {
        R.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      } catch (e) {
        log("error", "ui:mic-denied", e);
        recInfo.textContent = T("Microphone not available: ") + e.message;
        return;
      }
      const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"].find((x) => window.MediaRecorder && MediaRecorder.isTypeSupported(x)) || "";
      R.target = LAY.adding === "mic" ? LAY.cursor : null;
      R.mr = new MediaRecorder(R.stream, type ? { mimeType: type, audioBitsPerSecond: 128000 } : undefined);
      R.chunks = [];
      R.discard = false;
      R.mr.ondataavailable = (ev) => { if (ev.data && ev.data.size) R.chunks.push(ev.data); };
      R.mr.onstop = () => {
        clearInterval(R.timer);
        R.stream.getTracks().forEach((tr) => tr.stop());
        const chunks = R.chunks, mime = R.mr.mimeType || "audio/webm", discard = R.discard;
        R.mr = null; R.stream = null;
        recBtn.classList.remove("live"); recBtn.textContent = T("REC");
        if (discard || !chunks.length) { R.target = null; recInfo.textContent = T("Tap to start recording. Tap again to stop."); refresh(); return; }
        const ext = /ogg/.test(mime) ? "ogg" : "webm";
        const file = new File(chunks, `recording-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.${ext}`, { type: mime.split(";")[0] });
        if (R.target != null) { const at = R.target; R.target = null; recInfo.textContent = T("Tap to start recording. Tap again to stop."); addLayer(file, at); return; }
        recInfo.textContent = T("Recorded. Trim it below, or record again.");
        setAudioFile(file, "mic");
      };
      R.mr.start(250);
      R.t0 = Date.now();
      recBtn.classList.add("live"); recBtn.textContent = T("STOP");
      const upd = () => {
        const s = (Date.now() - R.t0) / 1000;
        recInfo.textContent = T("Recording… {0} s (max {1} s)", WAAS.i18n.num(s.toFixed(1)), MAX_RECORD);
        if (s >= MAX_RECORD) stopRecording(false);
      };
      upd();
      R.timer = setInterval(upd, 200);
      refresh();
    });

    // Sound effects block: tabs, buttons and the notes that explain what each setting does to this sound.
    const pct = (x) => Math.abs(Math.round((x - 1) * 100));
    function refreshSoundFx(p, showTrim, busy) {
      const ok = !p.missing && !p.silent, own = S.audioMode === "own", kind = S.visual ? S.visual.kind : "image";
      placeFileUi(ok && !own);
      sfxBox.style.display = ok ? "" : "none";
      S.sndKey = sndKeyOf(p);
      PV.canPlay = !!S.visual && (kind !== "image" || FX.isAnimated(fxNow()) || !!S.sndKey || PARTS.active(S.parts));
      if (S.sndKey && !busy && visible) prefetchSound();
      if (!ok) return;
      const a = p.audio.afx, pl = p.audio.plan, fx = fxNow(), picture = p.visual.disp;
      const avail = STABS.map(([id]) => id).filter((id) => (id !== "trim" || !own) && (id !== "loop" || (!own && !isStill(kind))));
      if (!avail.includes(S.stab)) S.stab = own ? "effects" : avail[0];
      const has = {
        speed: a.speed !== 1 || a.dir !== "normal" || (a.keepPitch && (own ? fx.speed !== 1 : a.speed !== 1 || a.loop === "perfect")),
        loop: a.loop !== "off", pitch: a.pitch !== 0, effects: a.filter !== "none", overlap: a.copies > 1, volume: a.fadeIn || a.fadeOut || a.louder,
      };
      for (const [id, b] of Object.entries(sTabBtns)) {
        b.style.display = avail.includes(id) ? "" : "none";
        b.classList.toggle("on", S.stab === id);
        b.classList.toggle("has", !!has[id]);
        sPanes[id].style.display = S.stab === id ? "" : "none";
      }
      for (const x of aSpeedBtns) x.b.classList.toggle("on", a.speed === x.v);
      for (const x of aDirBtns) x.b.classList.toggle("on", a.dir === x.id);
      keepBtn.classList.toggle("on", a.keepPitch);
      for (const x of loopBtns) x.b.classList.toggle("on", a.loop === x.id);
      for (const x of pitchBtns) x.b.classList.toggle("on", a.pitch === x.v);
      for (const x of aFilterBtns) x.b.classList.toggle("on", a.filter === x.id);
      for (const x of copyBtns) x.b.classList.toggle("on", a.copies === x.n);
      for (const x of volBtns) x.b.classList.toggle("on", a[x.k]);

      // Speed
      aSpeedCtl.style.display = own ? "none" : "";
      const dirName = (AFX.DIRS.find((d) => d.id === fx.dir) || {}).label || "";
      aSpeedNote.textContent = own
        ? T("The video's sound follows the picture (Picture → Speed: {0}).", fmtX(fx.speed) + (fx.dir !== "normal" ? ", " + dirName.toLowerCase() : "")) +
          (fx.speed === 1 ? "" : a.keepPitch ? T(" The voice keeps its pitch.") : T(" Faster sounds higher, slower deeper; «Keep the voice pitch» changes only the speed."))
        : [
          Math.abs(pl.passLen - p.audio.srcDur) > 0.01 ? T("Plays for {0} instead of {1}.", fmtT(pl.passLen), fmtT(p.audio.srcDur)) : "",
          a.speed === 1 ? (a.keepPitch && a.loop === "perfect" ? T("The perfect loop's small speed change keeps the pitch too.") : "")
            : a.keepPitch ? (a.speed > 1 ? T("Same voice, just faster.") : T("Same voice, just slower.")) : T("Faster sounds higher and slower sounds deeper, like a tape. «Keep the voice pitch» changes only the speed."),
        ].filter(Boolean).join(" ");
      aSpeedNote.style.display = aSpeedNote.textContent ? "" : "none";

      // Loop
      if (a.loop === "off") loopNote.textContent = picture > 0 ? T("«Repeat» plays the sound again and again for the whole picture ({0}). «Perfect loop» also nudges its speed so the repeats line up exactly with the picture: no cut at the end, smooth when the sticker loops.", fmtT(picture)) : "";
      else if (a.loop === "repeat") {
        loopNote.textContent = pl.unit >= picture - 0.01 ? T("The sound ({0}) is already as long as the picture: the picture loops under it instead.", fmtT(pl.unit))
          : T("Plays {0} times over the {1} picture.", WAAS.i18n.num((pl.reps).toFixed(pl.reps % 1 < 0.05 ? 0 : 1)), fmtT(picture)) + (Math.abs(pl.reps - Math.round(pl.reps)) > 0.03 ? T(" The last repeat is cut short: «Perfect loop» avoids that.") : "");
      } else {
        const change = pct(pl.snap), how = pl.snap > 1 ? T("sped up") : T("slowed down");
        const fit = pl.picLoops > 1 ? T("the picture loops exactly {0} times while it plays once ({1})", pl.picLoops, fmtT(pl.total))
          : pl.fits > 1 ? T("it plays exactly {0} times during the {1} picture ({2} each)", pl.fits, fmtT(picture), fmtT(pl.unit)) : T("it plays exactly once during the {0} picture", fmtT(picture));
        loopNote.textContent = (change < 1 ? T("Already a near-perfect fit: ") + fit + "." : T("Sound {0} {1}% so {2}.", how, change, fit)) +
          (!a.keepPitch && change >= 3 ? T(" If the voice sounds off, turn on «Keep the voice pitch» in Speed.") : "");
      }
      loopNote.style.display = loopNote.textContent ? "" : "none";

      // Effects
      const f = AFX.FILTERS.find((x) => x.id === a.filter);
      aFilterNote.textContent = f && f.id !== "none" ? f.desc : T("Pick one effect. Tap ▶ above to hear it.");

      // Overlap
      const gapSec = pl.passLen * a.gap;
      if (+gapIn.value !== Math.round(a.gap * 100)) gapIn.value = String(Math.round(a.gap * 100));
      gapIn.style.setProperty("--p", ((+gapIn.value - +gapIn.min) / (+gapIn.max - +gapIn.min)) * 100 + "%");
      gapBox.style.display = a.copies > 1 ? "" : "none";
      gapVal.textContent = fmtT(gapSec);
      riseBtn.classList.toggle("on", a.rising);
      overlapNote.textContent = a.copies > 1
        ? (a.rising ? T("{0} copies of the sound, each starting {1} after the one before and a little higher. Lasts {2} in all.", a.copies, fmtT(gapSec), fmtT(pl.unit))
          : T("{0} copies of the sound, each starting {1} after the one before. Lasts {2} in all.", a.copies, fmtT(gapSec), fmtT(pl.unit)))
        : T("Plays the sound several times on top of itself, each copy starting a little later: a chaotic crowd, a canon, or an endless «bruh».");

      // Summary + reset
      const names = AFX.summary(S.afx, own, pl);
      sfxSummary.textContent = names.length ? names.join(" · ") : own ? T("No sound effects yet: try Effects, Pitch or Overlap below.") : T("No sound effects yet: try Speed, Loop or Effects below.");
      sfxReset.style.display = names.length ? "" : "none";
      sndPlay.disabled = busy;
      soundBtn();
    }
    // Renders the sticker's sound shortly after a change (so ▶ starts at once) and keeps a playing preview current.
    function prefetchSound() {
      clearTimeout(SND.timer);
      SND.timer = setTimeout(async () => {
        if (G.busy || !visible || !S.sndKey) return;
        const snd = await sound();
        if (!snd || snd.key !== S.sndKey || G.busy) return;
        if (PV.playing && PV.key !== snd.key + "|" + PV.L.toFixed(3)) startPreview();
        else if (AU.kind === "sound" && AU.key !== snd.key) playPcm(snd.pcm, "sound", snd.key);
      }, 350);
    }

    // ---------------------------------------------------------------- parameters for the converter
    // Returns { visual, audio, fit } or { missing: "reason" }.
    // visual.dur is the source clip; visual.disp how long it plays with the speed/direction effects.
    function params() {
      const v = S.visual;
      if (!v) return { missing: T("Choose a picture first.") };
      const effects = fxNow();
      let visual;
      if (v.kind === "video") visual = { kind: "video", file: v.file, start: vTrim.start, dur: vTrim.len };
      else if (v.kind === "gif") visual = { kind: "gif", file: v.file, start: 0, dur: v.info.duration };
      else if (v.kind === "slides") visual = { kind: "slides", file: v.slides[0].file, slides: slideList(), trans: S.slideOpts.trans, timing: S.slideOpts.timing, start: 0, dur: 0 };
      else visual = { kind: "image", file: v.file, start: 0, dur: 0 };
      if (isMoving(v) && v.matte) visual.matte = { M: v.matte.M, outline: v.matte.outline, shadow: v.matte.shadow };
      visual.disp = FX.displayLen(visual.dur, effects);
      // No sound: a plain sticker. A still photo stays a still sticker; a moving one loops for the chosen length.
      const silent = () => {
        const moving = v.kind === "slides" || (v.kind === "image" && (FX.isAnimated(effects) || PARTS.active(S.parts)));
        const dur = !moving && v.kind === "image" ? 1 : isStill(v.kind) ? silentLen() : visual.disp;
        if (v.kind === "slides") visual.cuts = WAAS.slides.cuts(visual.slides.length, dur, visual.timing === "beat" ? "even" : visual.timing, null);
        return { visual, audio: { silent: true, dur, plan: null, afx: null }, fit: "repetir", effects, silent: true, still: !moving && v.kind === "image" };
      };
      let audio = null;
      if (S.audioMode === "none") return silent();
      if (S.audioMode === "own") {
        if (v.kind !== "video" || !S.videoAudio) return { missing: T("This picture has no sound: choose an audio file or record.") };
        // The video's own sound follows the picture's speed and direction.
        audio = { file: v.file, start: vTrim.start, srcDur: vTrim.len, tfx: { speed: effects.speed, dir: effects.dir } };
      } else if ((S.audioMode === "file" || S.audioMode === "mic" || S.audioMode === "search") && S.audioFile && aTrim.loaded && S.audioFileFrom === S.audioMode) {
        audio = { file: S.audioFile, start: aTrim.start, srcDur: aTrim.len, tfx: null };
      } else if (S.audioMode === "mic" && R.mr) {
        return { missing: T("Stop the recording first.") };
      } else if (!S.audioFile) {
        return silent();
      } else {
        return { missing: S.audioMode === "mic" ? T("Record some sound.") : S.audioMode === "search" ? T("Pick a sound from the list («Use»).") : T("Choose an audio file.") };
      }
      // Sound effects decide the sound's final length (speed, copies, loop over the picture).
      const own = !!audio.tfx;
      audio.afx = AFX.forSource(S.afx, own);
      audio.plan = AFX.plan({ srcLen: audio.srcDur, tfx: audio.tfx, afx: audio.afx, picture: own ? 0 : visual.disp });
      audio.dur = audio.plan.total;
      // Extra sounds that start before the sound ends; the background can be turned down under them.
      const lays = S.layers.filter((x) => x.at < audio.dur - 0.01);
      if (lays.length) {
        audio.layers = lays.map((x) => ({ file: x.file, at: x.at, start: x.start, len: x.len, vol: x.vol }));
        audio.bgVol = S.bgVol;
      }
      // Automatic: a sound shorter than the picture plays over the whole picture (never cut the picture short);
      // a longer sound makes the picture loop until the sound ends. A looped sound already covers the picture.
      // A slideshow spreads its photos over the sound.
      if (visual.kind === "slides") visual.cuts = WAAS.slides.cuts(visual.slides.length, audio.dur, visual.timing, visual.timing === "beat" ? beatCurve(audio.dur) : null);
      let fitMode = own || audio.afx.loop !== "off" ? "repetir" : S.fit;
      if (fitMode === "auto") fitMode = visual.kind !== "image" && audio.dur < visual.disp - 0.05 ? "independiente" : "repetir";
      return { visual, audio, fit: fitMode, effects };
    }
    const fileId = (x) => (x ? x.name + "|" + x.size + "|" + x.lastModified : "");
    // Without sound: «Auto» length is about 1.5 s per photo in a slideshow, 3 s for a moving photo.
    function silentLen() {
      const v = S.visual;
      if (S.silentLen) return S.silentLen;
      return v && v.kind === "slides" ? Math.min(10, Math.max(2, Math.round(v.slides.length * 1.5))) : 3;
    }
    function paramsKey() {
      const p = params();
      if (p.missing) return null;
      const aKey = p.silent ? ["silent", +p.audio.dur.toFixed(3)]
        : [fileId(p.audio.file), +p.audio.start.toFixed(3), +p.audio.srcDur.toFixed(3), +p.audio.dur.toFixed(3), p.audio.afx, +p.audio.plan.rate.toFixed(5)];
      return JSON.stringify([p.visual.kind, fileId(p.visual.file), +p.visual.start.toFixed(3), +p.visual.dur.toFixed(3),
        ...aKey, p.fit,
        +S.crop.z.toFixed(3), +S.crop.cx.toFixed(3), +S.crop.cy.toFixed(3), p.effects,
        p.visual.kind === "slides" ? [p.visual.slides.map((x) => [fileId(x.file), +x.crop.z.toFixed(3), +x.crop.cx.toFixed(3), +x.crop.cy.toFixed(3), PARTS.active(x.parts) ? x.parts : null]), p.visual.trans, p.visual.cuts] : null, layKey(p.audio),
        p.visual.kind === "image" && PARTS.active(S.parts) ? S.parts : null,
        S.visual.matte ? [fid(S.visual.matte.file), S.visual.matte.outline, !!S.visual.matte.shadow] : null]);
    }
    function stickerLength(p) {
      if (isStill(p.visual.kind) || p.fit !== "independiente") return p.audio.dur;
      return p.visual.disp;
    }

    // ---------------------------------------------------------------- 3. create
    const META_KEY = "waas-metadata";
    const meta0 = store.get(META_KEY, {}) || {};
    const packInput = h("input", { type: "text", maxLength: 128, placeholder: T("e.g. My sound stickers"), value: meta0.pack || "" });
    const authorInput = h("input", { type: "text", maxLength: 128, placeholder: T("e.g. your name"), value: meta0.author || "" });
    const saveMeta = () => store.set(META_KEY, { pack: packInput.value, author: authorInput.value });
    packInput.addEventListener("change", saveMeta);
    authorInput.addEventListener("change", saveMeta);
    const accurateChk = h("input", { type: "checkbox", checked: !!store.get("waas-accurate", false), "aria-label": T("Accurate video frames") });
    accurateChk.addEventListener("change", () => store.set("waas-accurate", accurateChk.checked));
    const createBtn = h("button", { class: "big", id: "create", textContent: T("Create sticker") });
    const cancelBtn = h("button", { class: "big alt", textContent: T("Cancel"), style: "display:none;margin-top:10px" });
    const barIn = h("div");
    const bar = h("div", { class: "bar", style: "display:none" }, barIn);
    const status = h("div", { class: "status" });
    const missing = h("div", { class: "muted", style: "margin-top:8px" });
    const resImg = h("img", { class: "preview", alt: T("sticker preview") });
    const resAudio = h("audio", { preload: "auto" });
    const playBoth = lab(h("button", { class: "btn" }), "play", T("Play with sound"));
    const resInfo = h("div", { class: "muted", style: "margin-top:8px" });
    const staleNote = h("div", { class: "note stale", style: "display:none;margin-top:8px" }, T("You changed something: tap «Create sticker» again to update it."));
    const result = h("div", { class: "result", style: "display:none" }, resImg, h("div", { class: "row", style: "justify-content:center" }, playBoth), resInfo, staleNote, resAudio);
    // «Sticker details»: a row that opens to the pack name, author and the slow-but-exact video option.
    const metaSub = h("small");
    const metaSync = () => {
      const pk = packInput.value.trim(), au = authorInput.value.trim();
      metaSub.textContent = pk || au ? [pk ? "«" + pk + "»" : "", au].filter(Boolean).join(" · ") : T("Pack name, author and options");
    };
    packInput.addEventListener("input", metaSync);
    authorInput.addEventListener("input", metaSync);
    metaSync();
    const metaBox = h("details", { class: "meta" },
      h("summary", null, ic("tag"), h("span", { class: "grow" }, T("Sticker details"), metaSub), lab(h("span", { class: "chev" }), "down")),
      h("div", { class: "in" },
        h("label", { class: "f", style: "margin-top:0" }, T("Pack name")), packInput, h("label", { class: "f" }, T("Author")), authorInput,
        h("label", { class: "row", style: "margin-top:14px;flex-wrap:nowrap;align-items:flex-start" },
          h("span", { class: "grow" }, T("Accurate video frames (slower)"), h("div", { class: "muted" }, T("Reads every frame one by one. Use it if a video sticker looks jerky."))), accurateChk)));
    const createSection = h("section", { style: "display:none" }, h("h2", null, h("span", { class: "n" }, "3"), T("Create")),
      metaBox,
      createBtn, cancelBtn, missing, bar, status, result);

    const setStatus = (txt, frac, isErr) => {
      status.textContent = txt || "";
      status.className = "status" + (isErr ? " err" : "");
      if (frac != null) { bar.style.display = frac > 0 && frac < 1 ? "" : "none"; barIn.style.width = Math.round(frac * 100) + "%"; }
      if (typeof updateDock === "function") updateDock();
    };

    // The sticker shown under «Create»: just made, or opened from My stickers.
    let resUrls = [];
    function showResult(res, key) {
      resUrls.forEach((u) => URL.revokeObjectURL(u));
      S.result = res;
      S.resultKey = key;
      const u1 = URL.createObjectURL(res.webp), u2 = res.ogg ? URL.createObjectURL(res.ogg) : "";
      resUrls = u2 ? [u1, u2] : [u1];
      resImg.src = u1;
      if (u2) resAudio.src = u2; else resAudio.removeAttribute("src");
      playBoth.parentNode.style.display = u2 ? "" : "none";
      const i = res.info;
      resInfo.textContent = `${res.ogg ? fmtT(i.duracion) + " · " : i.isAnimated === false ? T("Still") + " · " : fmtT(i.duracion) + " · "}${i.lado} px${i.fps ? " · " + i.fps + " fps" : ""} · ` + T("sticker {0}", fmtB(i.webpBytes || res.webp.size)) + (res.ogg ? T(" · sound {0}", fmtB(i.oggBytes)) : T(" · no sound"));
      result.style.display = "";
    }

    createBtn.addEventListener("click", async () => {
      if (CE.on) { await ceDone(); if (CE.on) return; } // still adjusting the cut-out: that counts
      const p = params();
      if (p.missing) return;
      if (R.mr) stopRecording(false);
      vTrim.stop(); aTrim.stop();
      const key = paramsKey();
      try {
        const res = await run("create", async (signal) => {
          setStatus(T("Reading frames…"), 0.01);
          // Moving parts follow the sticker's own sound, so render it first (it is cached for the sticker anyway).
          let parts = null;
          // Cut-out parts: the gaps behind them are filled in first (the same fill the preview shows).
          const filling = (f) => setStatus(T("Filling in behind the moving parts… {0}%", Math.round(f * 100)), 0.01);
          if (p.visual.kind === "image" && PARTS.active(S.parts)) {
            await sound();
            await fillsReady([{ src: photoSrc(), list: S.parts, dims: srcDims() }], signal, filling);
            parts = partsInput(stickerLength(p));
          } else if (p.visual.kind === "slides" && PARTS.active(allParts())) {
            await sound();
            const L = stickerLength(p), inp = partsInput(L, []), v = S.visual;
            const lst = slideList(), dimsOf = (x) => ({ w: x.info.width, h: x.info.height });
            const srcOf = (i) => (i === v.sel ? photoSrc() : v.slides[i].bmp ? slideSrc(v.slides[i]) : null);
            await fillsReady(lst.map((x, i) => ({ src: srcOf(i), list: x.parts, dims: dimsOf(x) })), signal, filling);
            const ins = lst.map((x, i) => (PARTS.active(x.parts) ? partsInput(L, x.parts, x.crop, dimsOf(x), srcOf(i)) : null));
            parts = { curve: inp.curve, hits: inp.hits, slides: ins.map((x) => x && x.list), fills: ins.map((x) => x && x.fill) };
          }
          setStatus(T("Reading frames…"), 0.01);
          const an = await WAAS.analyze({ ...p, parts, mode: { ...S.crop }, captureMethod: accurateChk.checked ? "saltos" : "reproduccion", signal, onProgress: (txt, f) => setStatus(txt, 0.02 + f * 0.48) });
          try {
            if (!an.auto) throw new Error(T("This clip does not fit WhatsApp's 1 MB limit even at the lowest quality. Make it shorter."));
            return await WAAS.create(an, {
              side: an.auto.side, fps: an.auto.fps, audio: p.audio, still: !!p.still, packName: packInput.value, publisher: authorInput.value,
              onProgress: (txt, f) => setStatus(txt, 0.5 + f * 0.5), signal,
            });
          } finally {
            WAAS.release(an);
          }
        });
        saveMeta();
        showResult(res, key);
        setStatus(T("Sticker ready. Check it, then send it below."), 1);
        buzz("success");
        setTimeout(() => sendSection.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
        keepInLibrary(res);
      } catch (e) {
        setStatus(e.name === "AbortError" ? T("Cancelled.") : T("Error: ") + friendly(e), 0, e.name !== "AbortError");
        if (e.name !== "AbortError") buzz("error");
      }
      refresh();
    });
    cancelBtn.addEventListener("click", () => { if (G.abort) G.abort.abort(); });
    playBoth.addEventListener("click", () => {
      if (!S.result || !S.result.ogg) return;
      vTrim.stop(); aTrim.stop(); stopAll();
      const u = resImg.src;
      resImg.src = "";
      resImg.src = u;
      resAudio.currentTime = 0;
      resAudio.play().catch((e) => log("warn", "ui:play-result", e));
    });

    // ---------------------------------------------------------------- 4. send
    const chatName = h("span");
    // A row of the send list: a round icon, what it does (and a second line), a chevron.
    const sendRow = (icn, txt, sub, main) => h("button", { class: "srow" + (main ? " main" : "") },
      h("span", { class: "si" }, ic(icn)), h("span", { class: "tl" }, txt, sub ? h("small", null, sub) : null), lab(h("span", { class: "chev" }), "right"));
    const sendOpenBtn = sendRow("send", h("span", null, T("Send to open chat "), chatName), null, true);
    const sendFwdBtn = sendRow("forward", T("Send to «You», then choose chats…"), T("Opens WhatsApp's Forward window"));
    const sendSelfBtn = sendRow("person", T("Only save to «You» chat"), T("Keep it to send later"));
    const saveBtn = sendRow("save", T("Save files to Downloads"), T("As files you can share anywhere"));
    // Into WhatsApp's own sticker tray (a pack), where WhatsApp is installed. Doesn't need WhatsApp Web.
    const packBtn = sendRow("library", T("Add to a WhatsApp pack"), T("Into WhatsApp's own sticker tray, with its sound"));
    packBtn.style.display = "none";
    const sendStatus = h("div", { class: "status" });
    const waNote = h("div", { class: "note" });
    const keepTip = h("span", null, T("To keep a sticker for later, send it to «You», then long-press it in WhatsApp and add it to favourites."));
    const sendSection = h("section", { style: "display:none" }, h("h2", null, h("span", { class: "n" }, "4"), T("Send")),
      waNote, h("div", { class: "slist", style: "margin-top:2px" }, sendOpenBtn, packBtn, sendFwdBtn, sendSelfBtn, saveBtn), sendStatus,
      h("div", { class: "muted tip" }, ic("info"), keepTip));

    const activeChatName = () => {
      try {
        const c = WAAS.waReady && WAAS.wa.getActiveChat();
        return c ? String(c.formattedTitle || c.name || (c.contact && c.contact.name) || "chat") : null;
      } catch (e) { return null; }
    };

    // Sends a sticker (the one just made, or one from My stickers). Returns true when sent.
    async function sendSticker(res, dest, forward, statusEl, retag) {
      statusEl.className = "status";
      try {
        await run("send", async () => {
          const i = res.info;
          if (retag && (packInput.value.trim() !== (i.paquete || "") || authorInput.value.trim() !== (i.autor || ""))) {
            res.webp = await WAAS.retagWebp(res.webp, { packName: packInput.value, publisher: authorInput.value, soundSha: i.soundSha256 });
            i.paquete = packInput.value.trim(); i.autor = authorInput.value.trim();
          }
          if (retag) saveMeta();
          await WAAS.wa.publish(res, { destino: dest, abrirReenviar: forward, onProgress: (txt) => { statusEl.textContent = txt; } });
        });
      } catch (e) {
        statusEl.textContent = T("Could not send: ") + e.message;
        statusEl.className = "status err";
        return false;
      }
      statusEl.textContent = forward ? T("Sent. Pick the chats in WhatsApp's Forward window.") : T("Sent");
      buzz("success");
      if (res.libId) {
        if (S.lib.last === res.libId) S.lib.lastSent = true;
        WAAS.lib.markSent(res.libId).catch((e) => log("warn", "ui:lib-sent", e));
      }
      if (forward || dest === "abierto") {
        hide();
        toast(forward ? T("Choose chats to forward to") : T("Sticker sent"));
      }
      return true;
    }
    const send = (dest, forward) => (S.result ? sendSticker(S.result, dest, forward, sendStatus, true) : null);
    sendOpenBtn.addEventListener("click", () => send("abierto", false));
    sendFwdBtn.addEventListener("click", () => send("propio", true));
    sendSelfBtn.addEventListener("click", () => send("propio", false));
    async function saveFiles(res, base, statusEl) {
      const A = bridge();
      try {
        if (A && A.saveFile) {
          const e1 = A.saveFile(base + ".webp", "image/webp", await toB64(res.webp));
          const e2 = res.ogg ? A.saveFile(base + ".ogg", "audio/ogg", await toB64(res.ogg)) : "";
          if (e1 || e2) throw new Error(e1 || e2);
          statusEl.className = "status";
          statusEl.textContent = T("Saved to Downloads/AudioStickers (") + base + (res.ogg ? ".webp and .ogg)." : ".webp).");
        } else {
          download(res.webp, base + ".webp");
          if (res.ogg) download(res.ogg, base + ".ogg");
        }
      } catch (e) {
        statusEl.className = "status err";
        statusEl.textContent = T("Could not save: ") + e.message;
      }
    }
    packBtn.addEventListener("click", async () => {
      if (!S.result) return;
      const say = (txt, err) => { sendStatus.className = "status" + (err ? " err" : ""); sendStatus.textContent = txt; };
      if (!S.result.libId) await keepInLibrary(S.result);
      if (!S.result.libId) { say(T("Keep it in My stickers first (it couldn't be saved there)."), true); return; }
      addToPackSheet(S.result.libId, say);
    });
    saveBtn.addEventListener("click", () => { if (S.result) saveFiles(S.result, baseName(S.visual && S.visual.file) + (S.result.ogg ? "-sound" : "-sticker"), sendStatus); });

    // ---------------------------------------------------------------- frame
    const closeBtn = h("button", { class: "x", title: T("Close"), "aria-label": T("Close") }, ic("close"));
    // Header: undo, redo, my stickers and settings.
    const undoBtn = h("button", { class: "ibtn", title: T("Undo"), "aria-label": T("Undo"), disabled: true }, ICONS.undo());
    const redoBtn = h("button", { class: "ibtn", title: T("Redo"), "aria-label": T("Redo"), disabled: true }, ICONS.redo());
    const libBtn = h("button", { class: "ibtn", title: T("My stickers"), "aria-label": T("My stickers") }, ICONS.library());
    const setBtn = h("button", { class: "ibtn", title: T("Settings"), "aria-label": T("Settings") }, ICONS.gear());
    // Theme: a sliding chooser on the Settings page.
    const themeItems = (WAAS.theme ? WAAS.theme.MODES : []).map((m) => {
      const b = h("button", { "data-mode": m }, { auto: T("Auto"), light: T("Light"), dark: T("Dark") }[m] || m);
      b.addEventListener("click", () => { WAAS.theme.set(m); refresh(); });
      return { m, b };
    });
    // ---------------------------------------------------------------- adjusting a photo's cut-out
    // «Adjust the cut-out»: the square shows the whole photo, faded where it was removed. Tap a person or a
    // thing to take it out, keep only it or bring it back, or use the brush. Nothing changes until «Done»
    // (one undo step); meanwhile the undo arrows step through what you did here. See cutedit.js for the masks.
    // Positions are fit units, as in Parts; CE.view = { z, x, y }: zoom, and the point in the middle.
    const CED = WAAS.cutedit, CE_N = 256, CE_MIN = 0.004;
    const CE_TOOLS = [
      { id: "remove", icon: "scissors", label: T("Take out"), hint: T("Tap who or what to take out"), note: T("Tap a person or a thing and it goes. With two people, tap the one you don't want.") },
      { id: "only", icon: "person", label: T("Keep only"), hint: T("Tap who or what to keep"), note: T("Tap the one you want: everything else goes.") },
      { id: "bring", icon: "plus", label: T("Bring back"), hint: T("Tap a faded part to bring it back"), note: T("Tap something faded and it comes back.") },
      { id: "erase", icon: "eraser", label: T("Erase"), hint: T("Paint over what should go"), note: T("Paint over what should go. Pinch to zoom in for the details."), brush: true },
      { id: "restore", icon: "brush", label: T("Restore"), hint: T("Paint over what should come back"), note: T("Paint over a faded part to bring it back. Pinch to zoom in for the details."), brush: true },
    ];
    const ceTool = () => CE_TOOLS.find((x) => x.id === CE.tool) || CE_TOOLS[0];
    const ceKey = () => "cut|" + fid(CE.v.edge.orig);
    const ceDrawFit = (ctx, side) => { const L = Math.max(CE.w, CE.h); ctx.drawImage(CE.photo, side * (0.5 - CE.w / L / 2), side * (0.5 - CE.h / L / 2), (side * CE.w) / L, (side * CE.h) / L); };
    function ceWarm() {
      if (!CE.on || CE.closing || !smartOn()) return;
      const key = ceKey(), sm = smart();
      if (sm.encodedKey === key || (sm.encoding && sm.encoding.key === key) || SM.failKey === key) return;
      sm.prepare(key, ceDrawFit, true).catch((e) => { SM.failKey = key; log("warn", "ui:cut-adjust-prepare", String(e.message || e)); });
    }
    // The alpha of a cut picture (file, at box of the photo) as a mask of the whole photo.
    async function ceMaskOf(file, box, w, hh) {
      const b = await createImageBitmap(file), c = new OffscreenCanvas(w, hh), x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(b, Math.round(box.x * w), Math.round(box.y * hh), Math.round(box.w * w), Math.round(box.h * hh));
      b.close();
      const d = x.getImageData(0, 0, w, hh).data, m = new Uint8Array(w * hh);
      for (let q = 0; q < m.length; q++) m[q] = d[q * 4 + 3];
      return m;
    }
    async function ceOpen() {
      const v = S.visual, e = v && v.edge;
      if (CE.on || G.busy || !e || !e.orig || !e.box) return;
      stopAll();
      CUT.msg = "";
      noteNow();
      await run("cut-adjust", async () => {
        try {
          const w = Math.max(1, Math.round(e.bw / e.box.w)), hh = Math.max(1, Math.round(e.bh / e.box.h));
          const o = await createImageBitmap(e.orig), photo = new OffscreenCanvas(w, hh), x = photo.getContext("2d", { willReadFrequently: true });
          x.imageSmoothingQuality = "high";
          x.drawImage(o, 0, 0, w, hh);
          o.close();
          const mask = await ceMaskOf(e.base, e.box, w, hh);
          const auto = e.auto && e.abox ? await ceMaskOf(e.auto, e.abox, w, hh) : mask;
          if (S.visual !== v) return;
          const cut = new OffscreenCanvas(w, hh);
          Object.assign(CE, { on: true, closing: false, v, w, h: hh, photo, img: x.getImageData(0, 0, w, hh), cut, auto, mask, tool: "remove", undo: [], redo: [], sh: null, view: { z: 1, x: 0.5, y: 0.5 }, drag: null, at: null });
          CE.pa = null; // the photo's own see-through parts, if it has any
          for (let q = 3; q < CE.img.data.length; q += 4) if (CE.img.data[q] < 255) { CE.pa = new Uint8Array(w * hh).map((_, i) => CE.img.data[i * 4 + 3]); break; }
          CE.ptrs.clear();
          ceMask(mask);
          log("info", "ui:cut-adjust", { w, h: hh, share: +CED.share(mask).toFixed(3), smart: SM.st });
        } catch (x) {
          CUT.msg = T("Could not open the cut-out: ") + friendly(x);
          log("warn", "ui:cut-adjust", x);
        }
      });
      if (!CE.on) return;
      const r = cropBox.getBoundingClientRect(), vh = window.innerHeight || 0;
      if (r.top < 40 || r.bottom > vh - 60) cropBox.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    function ceClose() {
      if (!CE.on) return;
      Object.assign(CE, { on: false, closing: false, v: null, photo: null, img: null, cut: null, auto: null, mask: null, pa: null, undo: [], redo: [], sh: null, drag: null, at: null });
      CE.ptrs.clear();
    }
    // Shows a mask (rows y0..y1 of it, or all).
    function ceMask(m, x0 = 0, y0 = 0, x1 = CE.w - 1, y1 = CE.h - 1) {
      CE.mask = m;
      const d = CE.img.data, w = CE.w;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = y * w + x; d[q * 4 + 3] = CE.pa ? Math.min(CE.pa[q], m[q]) : m[q]; }
      CE.cut.getContext("2d").putImageData(CE.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      ceDraw();
    }
    // A new state: the one before goes on the undo list.
    function ceKeep(before) {
      CE.undo.push(before);
      if (CE.undo.length > 30) CE.undo.shift();
      CE.redo = [];
    }
    function ceStep(d) {
      const from = d < 0 ? CE.undo : CE.redo, to = d < 0 ? CE.redo : CE.undo;
      if (!from.length || CE.closing || CE.drag) return;
      to.push(CE.mask);
      CE.sh = null;
      ceMask(from.pop());
      refresh();
    }
    let ceRaf = 0;
    const ceDraw = () => { if (!ceRaf) ceRaf = requestAnimationFrame(() => { ceRaf = 0; cePaint(); }); };
    function cePaint() {
      const B = cropBox.clientWidth;
      if (!CE.on || !B) return;
      const px = Math.round(B * Math.min(2, window.devicePixelRatio || 1) * (+host.style.zoom > 1 ? 1.5 : 1)), V = CE.view, L = Math.max(CE.w, CE.h);
      if (ceCanvas.width !== px) ceCanvas.width = ceCanvas.height = px;
      const x = ceCanvas.getContext("2d"), k = (px * V.z) / L;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, px, px);
      const ox = px / 2 - V.x * px * V.z + ((L - CE.w) / 2) * k, oy = px / 2 - V.y * px * V.z + ((L - CE.h) / 2) * k;
      x.imageSmoothingQuality = "high";
      x.globalAlpha = 0.25;
      x.drawImage(CE.photo, ox, oy, CE.w * k, CE.h * k);
      x.globalAlpha = 1;
      x.drawImage(CE.cut, ox, oy, CE.w * k, CE.h * k);
      const u = px / B;
      if (CE.sh && CE.sh.running && CE.sh.at) { // where you tapped, while it looks
        x.beginPath(); x.arc(((CE.sh.at.x - V.x) * V.z + 0.5) * px, ((CE.sh.at.y - V.y) * V.z + 0.5) * px, 11 * u, 0, 2 * Math.PI);
        x.fillStyle = "rgba(255,255,255,.6)"; x.fill(); x.lineWidth = 3 * u; x.strokeStyle = "#25d366"; x.stroke();
      }
      if (ceTool().brush && CE.at) {
        x.beginPath(); x.arc(CE.at.x * u, CE.at.y * u, CE.size * px, 0, 2 * Math.PI);
        x.lineWidth = 3 * u; x.strokeStyle = "rgba(0,0,0,.55)"; x.stroke();
        x.lineWidth = 1.5 * u; x.strokeStyle = "#fff"; x.stroke();
      }
    }
    const ceFit = (pt) => { const B = cropBox.clientWidth, V = CE.view; return { x: (pt.x / B - 0.5) / V.z + V.x, y: (pt.y / B - 0.5) / V.z + V.y }; };
    function ceView(z, x, y) {
      z = clamp(z, 1, VZ_MAX);
      const m = 0.5 / z;
      CE.view = { z, x: clamp(x, m, 1 - m), y: clamp(y, m, 1 - m) };
      ceDraw(); partHints();
    }
    // ---- brush
    function ceBrush(a, b) {
      const L = Math.max(CE.w, CE.h), r = Math.max(1, (CE.size / CE.view.z) * L), add = CE.tool === "restore", m = CE.mask;
      const ax = a.x * L - (L - CE.w) / 2, ay = a.y * L - (L - CE.h) / 2, dx = (b.x - a.x) * L, dy = (b.y - a.y) * L, len = dx * dx + dy * dy;
      const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r - 1)), x1 = Math.min(CE.w - 1, Math.ceil(Math.max(ax, ax + dx) + r + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r - 1)), y1 = Math.min(CE.h - 1, Math.ceil(Math.max(ay, ay + dy) + r + 1));
      if (x1 < x0 || y1 < y0) return;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, t = len ? clamp((px * dx + py * dy) / len, 0, 1) : 0;
        const on = clamp((r - Math.hypot(px - t * dx, py - t * dy)) / 1.5 + 0.5, 0, 1) * 255, q = y * CE.w + x;
        m[q] = add ? Math.max(m[q], on) : Math.min(m[q], 255 - on);
      }
      ceMask(m, x0, y0, x1, y1);
    }
    // ---- taps
    function cePick(id) {
      CE.tool = id; CE.at = null; CE.sh = null;
      const r = cropBox.getBoundingClientRect(), vh = window.innerHeight || 0;
      if (r.top < 40 || r.bottom > vh - 60) cropBox.scrollIntoView({ behavior: "smooth", block: "center" });
      refresh(); ceDraw();
    }
    // Shape k of the last tap, from how things were before it. False when it changes nothing or leaves nothing.
    function ceUse(sh, k) {
      const sp = sh.shapes[k], m = CED.apply(sh.before, CE.w, CE.h, sp.bits, sp.N, sh.op, CE.auto);
      let diff = 0;
      for (let q = 0; q < m.length; q++) if (m[q] > 127 !== sh.before[q] > 127) diff++;
      if (diff < m.length * 0.0002) return "same";
      if (CED.share(m) < CE_MIN) return "empty";
      if (!sh.kept) { ceKeep(sh.before); sh.kept = true; }
      sh.idx = k;
      ceMask(m);
      return "";
    }
    const ceSay = (why, op) => ptoast(why === "empty" ? T("That would leave nothing, so it was ignored.") : op === "only" ? T("There's nothing else to take out.") : op === "bring" ? T("That's already in the sticker.") : T("Nothing to take out there."));
    async function ceTap(pt) {
      const f = ceFit(pt), N = CE_N, L = Math.max(CE.w, CE.h), op = CE.tool;
      if (Math.abs(f.x - 0.5) > CE.w / L / 2 || Math.abs(f.y - 0.5) > CE.h / L / 2) { ptoast(T("Tap on the picture.")); return; }
      const kept = CED.grid(CE.mask, CE.w, CE.h, N);
      let cur = kept;
      if (op === "bring") { const a = CED.grid(CE.auto, CE.w, CE.h, N); cur = a.map((b, q) => (b && !kept[q] ? 1 : 0)); }
      const pc = CED.pieces(cur, N), tx = Math.floor(f.x * N), ty = Math.floor(f.y * N);
      // The piece under the finger (or right next to it).
      const near = (bits, R) => {
        let best = -1, bd = 1e9;
        for (let y = Math.max(0, ty - R); y <= Math.min(N - 1, ty + R); y++) for (let x = Math.max(0, tx - R); x <= Math.min(N - 1, tx + R); x++) {
          const d = (x - tx) ** 2 + (y - ty) ** 2;
          if (bits[y * N + x] && d < bd) { bd = d; best = y * N + x; }
        }
        return best;
      };
      if (op === "bring" && near(kept, 0) >= 0) { ceSay("same", op); return; }
      const at = near(cur, Math.max(1, Math.round(6 / CE.view.z)));
      if (op !== "bring" && at < 0) { ptoast(T("That's already out. Tap something that isn't faded.")); return; }
      const total = pc.list.reduce((s, p) => s + p.area, 0), piece = at >= 0 ? pc.list.find((p) => p.id === pc.lab[at]) : null;
      // A piece on its own (two people standing apart) needs no smart select.
      const apart = !!piece && (op === "bring" ? piece.area >= 20 : pc.list.some((p) => p !== piece && p.area > total * 0.04) || piece.area < total * 0.5);
      const sh = { op, before: CE.mask, at: f, shapes: [], idx: 0, kept: false, running: false };
      CE.sh = sh;
      if (apart) {
        sh.shapes = [{ bits: cur.map((b, q) => (b && pc.lab[q] === piece.id ? 1 : 0)), N, area: piece.area }];
        const why = ceUse(sh, 0);
        if (why) { CE.sh = null; ceSay(why, op); refresh(); return; }
        log("info", "ui:cut-adjust-tap", { op, how: "piece" });
      }
      if (!smartOn()) {
        if (!apart) {
          CE.sh = null;
          if (SM.st === "none") ptoast(op === "bring" ? T("Use «Restore» to paint it back.") : T("It's all one piece here: use «Erase» to paint over what should go."));
          else {
            ptoast(SM.st === "downloading" ? T("Smart select is still downloading. The brush works meanwhile.") : op === "bring" ? T("Get smart select below to tap this back, or paint with «Restore».") : T("It's all one piece here, so a tap can't split it yet: get smart select below, or use «Erase»."));
            if (SM.st !== "downloading") { SM.later = false; store.set("waas-smart-later", false); }
          }
        }
        refresh();
        return;
      }
      sh.running = true;
      refresh(); ceDraw();
      try {
        const sm = smart(), key = ceKey();
        let r = null;
        for (let t = 0; !r; t++) {
          sh.waiting = sm.encodedKey !== key;
          partHints();
          await sm.prepare(key, ceDrawFit);
          if (CE.sh !== sh) return;
          sh.waiting = false;
          partHints();
          try { r = await sm.segment(key, [[f.x, f.y]], [1]); } catch (e) { if (!/not-encoded/.test(e.message) || t) throw e; }
        }
        if (CE.sh !== sh) return;
        // Only what the shape has in the picture as it is now counts.
        const M = r.N, now = CED.grid(sh.before, CE.w, CE.h, M);
        const found = r.shapes.map((s) => {
          let area = 0;
          for (let q = 0; q < M * M; q++) if (s.bits[q] && (op === "bring") === !now[q]) area++;
          return { bits: s.bits, N: M, score: s.score, area: area / (M * M) };
        }).filter((s) => s.area > 0.0003).sort((a, b) => a.area - b.area);
        if (apart) {
          const whole = sh.shapes[0].area / (N * N);
          sh.shapes = [...found.filter((s) => s.area < whole * 0.85), sh.shapes[0]];
          sh.idx = sh.shapes.length - 1;
        } else {
          const all = now.reduce((a, b) => a + b, 0) / (M * M), best = found.reduce((a, s) => Math.max(a, s.score), 0);
          sh.shapes = found;
          // The whole person rather than their shirt: the biggest shape that is about as good, but not everything.
          const ok = found.map((s, i) => i).filter((i) => found[i].score >= best - 0.15 && (op === "bring" || found[i].area < all * 0.9));
          const k = ok.length ? ok[ok.length - 1] : found.findIndex((s) => s.score === best);
          const why = k < 0 ? "none" : ceUse(sh, k);
          if (why) { CE.sh = null; if (why === "none") ptoast(T("Nothing found there. Try another spot, or the brush.")); else ceSay(why, op); }
          else log("info", "ui:cut-adjust-tap", { op, how: "smart", shapes: found.length, k, scores: found.map((s) => +s.score.toFixed(2)) });
        }
      } catch (e) {
        log("warn", "ui:cut-adjust-smart", String(e.message || e));
        if (CE.sh === sh && !apart) { CE.sh = null; ptoast(T("Smart select didn't work this time: use the brush.")); }
      } finally {
        sh.running = false;
        refresh(); ceDraw();
      }
    }
    function ceShape(d) {
      const sh = CE.sh;
      if (!sh || sh.running) return;
      for (let k = sh.idx + d; k >= 0 && k < sh.shapes.length; k += d) if (!ceUse(sh, k)) break;
      refresh();
    }
    // ---- gestures: one finger taps or paints (drags the view with a tap tool), two zoom and move
    function ceDown(ev) {
      const pt = localPt(ev);
      try { cropBox.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      ev.preventDefault();
      if (CE.closing) return;
      CE.ptrs.set(ev.pointerId, pt);
      if (CE.ptrs.size === 2) {
        const [a, b] = [...CE.ptrs.values()];
        // The dab the first finger made wasn't meant.
        if (CE.drag && CE.drag.kind === "brush") ceMask(CE.drag.before);
        CE.at = null;
        CE.drag = { kind: "view", d0: Math.max(10, dist(a, b)), f: ceFit(centroid([a, b])), z: CE.view.z };
        return;
      }
      if (CE.ptrs.size > 2) return;
      if (ceTool().brush) {
        CE.sh = null;
        const f = ceFit(pt);
        CE.drag = { kind: "brush", before: CE.mask, last: f };
        CE.mask = Uint8Array.from(CE.mask);
        CE.at = pt;
        ceBrush(f, f);
      } else CE.drag = { kind: "tap", start: pt, f: ceFit(pt) };
    }
    function ceMove(ev) {
      const pt = localPt(ev), d = CE.drag, B = cropBox.clientWidth;
      if (!CE.ptrs.has(ev.pointerId)) { if (ceTool().brush && ev.pointerType === "mouse") { CE.at = pt; ceDraw(); } return; }
      CE.ptrs.set(ev.pointerId, pt);
      if (!d) return;
      if (d.kind === "brush") { const f = ceFit(pt); CE.at = pt; ceBrush(d.last, f); d.last = f; return; }
      if (d.kind === "tap" && dist(pt, d.start) > 12) d.kind = "pan";
      if (d.kind === "view" || d.kind === "pan") {
        const pts = [...CE.ptrs.values()];
        if (d.kind === "view" && pts.length < 2) return;
        const c = d.kind === "view" ? centroid(pts) : pt, z = d.kind === "view" ? clamp((d.z * dist(pts[0], pts[1])) / d.d0, 1, VZ_MAX) : CE.view.z;
        ceView(z, d.f.x - (c.x / B - 0.5) / z, d.f.y - (c.y / B - 0.5) / z);
      }
    }
    function ceUp(ev) {
      CE.ptrs.delete(ev.pointerId);
      if (CE.ptrs.size) return;
      const d = CE.drag;
      CE.drag = null;
      if (ev.pointerType !== "mouse") CE.at = null;
      if (!d) return;
      if (d.kind === "brush") {
        if (CED.share(CE.mask) < CE_MIN) { ceMask(d.before); ceSay("empty"); } else if (CE.mask.some((a, q) => a !== d.before[q])) ceKeep(d.before);
        ceDraw(); refresh();
      } else if (d.kind === "tap" && ev.type === "pointerup") ceTap(d.start);
    }
    function ceWheel(ev) {
      const pt = localPt(ev), f = ceFit(pt), B = cropBox.clientWidth, z = clamp(CE.view.z * Math.exp(-ev.deltaY * 0.0015), 1, VZ_MAX);
      ceView(z, f.x - (pt.x / B - 0.5) / z, f.y - (pt.y / B - 0.5) / z);
    }
    // ---- done, cancel
    async function ceDone() {
      if (!CE.on || CE.closing || G.busy) return;
      if (!CE.undo.length) { ceClose(); refresh(); return; }
      const e0 = CE.v.edge;
      let ok = false;
      CE.closing = true; CE.sh = null; CUT.msg = "";
      await run("picture", async () => {
        try {
          const cut = await FX.trimToSubject(await CE.cut.convertToBlob({ type: "image/png" }), e0.base.name);
          const same = CE.mask === CE.auto;
          const e = { ...e0, base: cut.file, box: cut.box, bw: cut.width, bh: cut.height, auto: same ? null : e0.auto || e0.base, abox: same ? null : e0.abox || e0.box };
          // Framed by hand: it stays where it was. Otherwise what is left fills the square.
          const a = picRect(CE.v), da = srcDims(), c = { ...S.crop }, fit = sameCrop(c, FIT());
          await swapStill(await edgeFile(e), e, fit ? "fit" : null);
          const b = picRect(S.visual), db = srcDims();
          if (!fit && a && b) {
            const size = (d, r) => (d.w * Math.min(1 / d.w, 1 / d.h)) / r.w;
            S.crop = { z: clamp((c.z * size(da, a.r)) / size(db, b.r), 0.2, 12), cx: (a.r.x + c.cx * a.r.w - b.r.x) / b.r.w, cy: (a.r.y + c.cy * a.r.h - b.r.y) / b.r.h };
          }
          ok = true;
          log("info", "ui:cut-adjusted", { steps: CE.undo.length, share: cut.share });
        } catch (x) {
          CE.closing = false;
          CUT.msg = T("Could not change the cut-out: ") + friendly(x);
          log("warn", "ui:cut-adjusted", x);
        }
      });
      if (ok) { ceClose(); refresh(); requestAnimationFrame(applyCrop); ptoast(T("Cut-out changed"), true); }
      else refresh();
    }
    const ceBtn = h("button", { class: "big alt", style: "margin-bottom:16px", onclick: () => ceOpen() }, ic("brush"), T("Take out or bring back parts"));
    const ceToolBtns = CE_TOOLS.map((x) => ({ x, b: chipBtn(x.icon, x.label, () => cePick(x.id)) }));
    const ceNote = h("div", { class: "muted", style: "margin-top:10px" });
    const ceSizeBtns = [[0.025, T("Small")], [0.05, T("Medium")], [0.1, T("Large")]].map(([k, label]) => ({ k, b: h("button", { onclick: () => { CE.size = k; refresh(); } }, label) }));
    const ceSizeBox = h("div", { style: "margin-top:12px" }, h("label", { class: "f" }, T("Brush size")), h("div", { class: "seg" }, ceSizeBtns.map((x) => x.b)));
    const ceCancel = h("button", { class: "link", onclick: () => {
      const m = CE.mask, u = CE.undo;
      if (!u.length) { ceClose(); refresh(); return; }
      actionSheet(T("Discard these changes?"), T("The cut-out goes back to how it was before you started adjusting it."), [
        { label: T("Discard changes"), icon: "reset", danger: true, run: () => { if (CE.mask === m) { ceClose(); refresh(); } } }]);
    } }, T("Cancel"));
    const ceReset = h("button", { class: "link", onclick: () => {
      if (!CE.on || CE.closing || CE.drag) return;
      ceKeep(CE.mask); CE.sh = null; ceMask(CE.auto); refresh();
      ptoast(T("Back to the automatic cut-out"), () => { if (CE.on) ceStep(-1); });
    } }, ic("reset"), T("Start again"));
    const ceApply = h("button", { class: "big", style: "margin-top:14px", onclick: () => ceDone() }, ic("check"), T("Done"));
    const ceSmart = h("div");
    const ceBox = h("div", { style: "display:none" }, h("div", { class: "chips" }, ceToolBtns.map((x) => x.b)), ceNote, ceSizeBox, ceSmart, ceApply,
      h("div", { class: "row", style: "margin-top:6px" }, ceReset, h("span", { class: "grow" }), ceCancel));
    panes.cut.prepend(ceBtn, ceBox);
    refreshers.add(() => {
      const v = S.visual, e = v && v.kind === "image" ? v.edge : null, isCut = !!(e && e.orig && e.box);
      if (CE.on && !CE.closing) {
        if (v !== CE.v) ceClose();
        else if (S.tab !== "cut") setTimeout(ceDone, 0); // off to another tool: what you did stays
      }
      const on = CE.on, busy = G.busy;
      cropBox.classList.toggle("cutting", on);
      ceCanvas.style.display = on ? "" : "none";
      ceBtn.style.display = isCut && !on ? "" : "none";
      ceBtn.disabled = busy;
      ceBox.style.display = on ? "" : "none";
      playFab.style.visibility = on ? "hidden" : "";
      // Smart select's offer is shown where it is useful: here or in Parts.
      if (on) { if (smartCard.parentNode !== ceSmart) ceSmart.append(smartCard, smartLink); }
      else if (smartCard.parentNode !== panes.parts) partEdit.before(smartCard, smartLink);
      undoButtons();
      if (!on) return;
      edgeBox.style.display = origLink.style.display = "none";
      cutNote.style.display = CUT.msg ? "" : "none";
      const t = ceTool();
      for (const { x, b } of ceToolBtns) { b.classList.toggle("on", x.id === t.id); b.disabled = busy; }
      for (const x of ceSizeBtns) { x.b.classList.toggle("on", x.k === CE.size); x.b.disabled = busy; }
      ceSizeBox.style.display = t.brush ? "" : "none";
      ceNote.textContent = t.note + (CE.sh && CE.sh.shapes.length > 1 && !CE.sh.running ? " " + T("Too much or too little? Use − Smaller / Bigger ＋ on the square.") : "");
      ceReset.style.display = CE.mask !== CE.auto ? "" : "none";
      ceApply.disabled = ceReset.disabled = ceCancel.disabled = busy;
      smartCheck();
      smartCardRefresh();
      ceWarm();
      partHints();
      ceDraw();
    });
    refreshers.add(() => { if (!CE.on) cutNote.style.display = ""; });

    const canUpdate = () => !!(bridge() && typeof bridge().checkUpdates === "function");
    const canAct = () => !!(bridge() && typeof bridge().appAction === "function");
    const toastEl = h("div", { class: "toast", role: "status" });
    let toastTimer = 0;
    // Short message inside the panel (the Android toast is for when the panel closes).
    // withUndo: the message carries an «Undo» button (and stays a little longer); a function: what Undo does
    // (otherwise it undoes the last change in the editor).
    const ptoast = (txt, withUndo) => {
      if (withUndo) {
        const u = h("button", { class: "tu" }, T("Undo"));
        u.addEventListener("click", () => { toastEl.classList.remove("on"); if (typeof withUndo === "function") withUndo(); else step(-1); });
        toastEl.replaceChildren(h("span", { class: "grow" }, txt), u);
      } else toastEl.textContent = txt;
      toastEl.classList.toggle("act", !!withUndo);
      toastEl.classList.add("on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove("on", "act"), withUndo ? 4500 : 1800);
    };
    // Bottom bar: the next step stays in reach while you scroll through the options.
    const dockTxt = h("div", { class: "txt" });
    const dockBarIn = h("div");
    const dockBar = h("div", { class: "bar", style: "display:none" }, dockBarIn);
    const dockBtn = h("button", { class: "big" });
    const dock = h("div", { class: "dock", style: "display:none" }, h("div", { class: "txt" }, dockTxt, dockBar), dockBtn);
    const body = h("div", { class: "body" }, picSection, soundSection, createSection, sendSection);
    const backBtn = h("button", { class: "ibtn", title: T("Back"), "aria-label": T("Back"), style: "display:none" }, ICONS.back());
    const titleEl = h("h1", null, T("Audio sticker"));
    const libView = h("div", { class: "body lib", style: "display:none" });
    const setView = h("div", { class: "body set", style: "display:none" });
    const asheet = h("div", { class: "asheet", style: "display:none" });
    const header = h("header", null, h("span", { class: "grab", "aria-hidden": "true" }), backBtn, titleEl, undoBtn, redoBtn, libBtn, setBtn, closeBtn);
    const sheet = h("div", { class: "sheet" }, header, body, libView, setView, dock, toastEl, asheet);
    root.append(sheet);
    closeBtn.addEventListener("click", () => hide());
    sheet.addEventListener("animationend", (ev) => { if (ev.target === sheet) sheet.classList.remove("enter"); });
    // Swipe the top bar down to close the panel, like a sheet. A short or slow pull springs back.
    let swipe = null;
    header.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest && ev.target.closest("button")) return;
      const r = sheet.getBoundingClientRect();
      swipe = { y0: ev.clientY, t0: performance.now(), dy: 0, k: sheet.offsetHeight ? r.height / sheet.offsetHeight : 1, id: ev.pointerId };
      try { header.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    });
    header.addEventListener("pointermove", (ev) => {
      if (!swipe) return;
      swipe.dy = Math.max(0, (ev.clientY - swipe.y0) / swipe.k);
      if (swipe.dy > 4) { sheet.style.transition = "none"; sheet.style.transform = `translateY(${swipe.dy}px)`; }
    });
    const swipeEnd = () => {
      if (!swipe) return;
      const { dy, t0 } = swipe, fast = dy / Math.max(1, performance.now() - t0) > 0.6;
      swipe = null;
      if (dy > 140 || (dy > 50 && fast)) { buzz("tick"); hide(); return; }
      sheet.style.transition = "transform .3s cubic-bezier(.2,.85,.3,1)";
      sheet.style.transform = "";
    };
    header.addEventListener("pointerup", swipeEnd);
    header.addEventListener("pointercancel", swipeEnd);
    // A light tick when you pick something (a choice, a switch, a tool, a filter).
    sheet.addEventListener("click", (ev) => {
      const b = ev.target.closest && ev.target.closest(".seg button, .tgl, .chipb, .tab, .tile, .slth");
      if (b && !b.disabled) buzz("tick");
    });

    // ---------------------------------------------------------------- action sheet
    // Choices that slide up from the bottom (to confirm a delete, or a sticker's quick actions), with Cancel
    // apart from them. Tapping outside or Android's back cancels.
    const AS = { close: null };
    function actionSheet(title, msg, actions) {
      if (AS.close) AS.close();
      const close = (fn) => {
        if (AS.close !== doClose) return;
        AS.close = null;
        asheet.classList.remove("on");
        setTimeout(() => { if (!AS.close) { asheet.style.display = "none"; asheet.replaceChildren(); } }, 260);
        if (fn) fn();
      };
      const doClose = () => close();
      const card = h("div", { class: "asc" }, title || msg ? h("div", { class: "ash" }, title ? h("b", null, title) : null, msg ? h("span", null, msg) : null) : null,
        ...actions.map((a) => {
          const b = h("button", { class: "asb" + (a.danger ? " danger" : "") }, ic(a.icon), a.label);
          b.disabled = !!a.disabled;
          b.addEventListener("click", () => close(a.run));
          return b;
        }));
      const cancel = h("button", { class: "asb cancel" }, T("Cancel"));
      cancel.addEventListener("click", doClose);
      const back = h("div", { class: "asback" });
      back.addEventListener("click", doClose);
      asheet.replaceChildren(back, h("div", { class: "aswrap", role: "dialog", "aria-label": title || T("Choose") }, card, cancel));
      asheet.style.display = "";
      AS.close = doClose;
      requestAnimationFrame(() => requestAnimationFrame(() => asheet.classList.add("on")));
    }

    // ---------------------------------------------------------------- settings
    // A page like My stickers: theme, WhatsApp's page, updates, the debug log, and about.
    const SET = { open: false };
    const setRow = (icn, txt, sub, onclick) => {
      const b = h("button", { class: "srow" }, h("span", { class: "si" }, ic(icn)), h("span", { class: "tl" }, txt, sub ? h("small", null, sub) : null), lab(h("span", { class: "chev" }), "right"));
      b.addEventListener("click", onclick);
      return b;
    };
    const group = (title, foot, ...rows) => h("div", { class: "group" }, title ? h("div", { class: "gh" }, title) : null,
      h("div", { class: "slist" }, ...rows.filter(Boolean)), foot ? h("div", { class: "muted gf" }, foot) : null);
    // Language: Auto (the phone's), English or Español. The panel is built in one language, so changing it
    // reloads WhatsApp (a few seconds); if something is being made, ask first.
    const langItems = WAAS.i18n ? WAAS.i18n.MODES.map((m) => {
      const b = h("button", { "data-lang": m, lang: m === "auto" ? null : m }, m === "auto" ? T("Auto") : WAAS.i18n.NAMES[m]);
      b.addEventListener("click", () => {
        if (m === WAAS.i18n.mode) return;
        const apply = () => {
          WAAS.i18n.set(m);
          log("info", "ui:language", { mode: m });
          setTimeout(() => location.reload(), 150);
        };
        if (!S.visual) return apply();
        actionSheet(T("Change the language?"), T("WhatsApp reloads to change it (a few seconds). The sticker you're making now is lost, unless it's in My stickers."), [
          { label: T("Change and reload"), icon: "remix", run: apply },
        ]);
      });
      return { m, b };
    }) : [];
    function renderSettings() {
      setView.replaceChildren(
        WAAS.theme ? group(T("Appearance"), T("Auto follows your phone's dark mode. The theme applies to WhatsApp too."),
          h("div", { class: "sitem" }, h("div", { class: "seg" }, themeItems.map((x) => x.b)))) : null,
        WAAS.i18n ? group(T("Language"), T("Auto follows your phone's language. Changing it reloads WhatsApp."),
          h("div", { class: "sitem" }, h("div", { class: "seg" }, langItems.map((x) => x.b)))) : null,
        canAct() ? group(T("WhatsApp"), null,
          setRow("zoom", T("Page width…"), T("Bigger text, or more room"), () => bridge().appAction("pageWidth")),
          setRow("remix", T("Reload WhatsApp"), T("If WhatsApp stops responding"), () => bridge().appAction("reload"))) : null,
        group(T("Help"), T("The debug log helps whoever is helping you if something fails. It has no photos or sounds."),
          canUpdate() ? setRow("update", "Check for updates", "Audio Stickers " + WAAS.VERSION, () => { try { bridge().checkUpdates(); } catch (e) { log("warn", "ui:update", e); } }) : null,
          setRow("log", T("Share debug log"), null, () => shareLog())),
        group(T("About"), null, h("div", { class: "sitem about" },
          h("b", null, "Audio Stickers " + WAAS.VERSION),
          h("p", null, T("Makes WhatsApp stickers with sound. Unofficial: it runs WhatsApp Web, so a WhatsApp update can break it.")),
          h("p", null, T("Everything is made on your phone. Conversion and sending are adapted from WA-audio-stickers by Shirtep and its English fork by vish-4-1 (PolyForm Noncommercial 1.0.0).")))));
      refresh();
    }
    function openSettings() {
      vTrim.stop(); aTrim.stop(); stopAll();
      if (LIB.open) closeLibrary();
      SET.open = true;
      body.style.display = "none";
      setView.style.display = "";
      setView.scrollTop = 0;
      renderSettings();
      setHeader();
    }
    function closeSettings() {
      if (!SET.open) return;
      SET.open = false;
      setView.style.display = "none";
      setView.replaceChildren();
      body.style.display = "";
      setHeader();
      refresh();
    }
    setBtn.addEventListener("click", openSettings);

    // ---------------------------------------------------------------- my stickers (library)
    // Replaces the editor while open: a grid of everything you made, then one sticker to send again,
    // edit again, save or delete. The editor underneath stays as it was.
    // Two tabs: «Mine» (made here) and «In this chat» (stickers in the open WhatsApp chat, to remix).
    const LIB = { open: false, detail: null, urls: [], gen: 0, tab: "mine", chat: new Map() };
    const libRevoke = () => { LIB.urls.forEach((u) => URL.revokeObjectURL(u)); LIB.urls = []; };
    const libUrl = (blob) => { const u = URL.createObjectURL(blob); LIB.urls.push(u); return u; };
    const fmtDate = (ts) => {
      const d = new Date(ts), now = new Date();
      const day = d.toDateString() === now.toDateString() ? T("Today")
        : d.toDateString() === new Date(now - 864e5).toDateString() ? T("Yesterday")
        : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
      return day + ", " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    };
    const setHeader = () => {
      const on = LIB.open || SET.open;
      backBtn.style.display = on ? "" : "none";
      header.classList.toggle("sub", on);
      titleEl.textContent = SET.open ? T("Settings") : !on ? T("Audio sticker") : LIB.detail && LIB.detail.pick ? T("Add stickers")
        : LIB.detail && LIB.detail.pack ? LIB.detail.name : LIB.detail ? T("Sticker") : LIB.tab === "chat" ? T("Stickers in this chat") : LIB.tab === "packs" ? T("Packs") : T("My stickers");
      for (const b of [undoBtn, redoBtn, libBtn]) b.style.display = on ? "none" : "";
      setBtn.style.display = SET.open ? "none" : "";
      sheet.classList.remove("scrolled");
    };
    function openLibrary(tab) {
      if (tab) LIB.tab = tab;
      if (WAAS.packs) WAAS.packs.support(true); // WhatsApp may have been updated meanwhile
      if (SET.open) closeSettings();
      vTrim.stop(); aTrim.stop(); stopAll();
      try { resAudio.pause(); } catch (e) { /* ignore */ }
      LIB.open = true;
      body.style.display = "none";
      libView.style.display = "";
      renderGrid();
    }
    function closeLibrary() {
      if (!LIB.open) return;
      LIB.open = false;
      LIB.detail = null;
      LIB.gen++;
      LIB.chat.clear();
      libRevoke();
      libView.replaceChildren();
      libView.style.display = "none";
      body.style.display = "";
      RECENT.done = false;
      setHeader();
      refresh();
    }
    function libTabs() {
      const mk = (id, label) => {
        const b = h("button", { class: LIB.tab === id ? "on" : "" }, label);
        b.addEventListener("click", () => { if (LIB.tab !== id) { LIB.tab = id; renderGrid(); } });
        return b;
      };
      return h("div", { class: "seg ltabs" }, mk("mine", T("Mine")), packsOn() ? mk("packs", T("Packs")) : null, mk("chat", T("In this chat")));
    }
    async function renderGrid() {
      if (LIB.tab === "chat") return renderChat();
      if (LIB.tab === "packs") { if (packsOn()) return renderPacks(); LIB.tab = "mine"; }
      const gen = ++LIB.gen;
      LIB.detail = null;
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      let items, use;
      try {
        [items, use] = await Promise.all([WAAS.lib.list(), WAAS.lib.usage()]);
      } catch (e) {
        if (gen === LIB.gen) libView.replaceChildren(h("div", { class: "status err" }, T("Could not open My stickers: ") + friendly(e)));
        return;
      }
      if (gen !== LIB.gen) return;
      if (!items.length) {
        const make = h("button", { class: "big", style: "margin-top:18px" }, T("Make a sticker"));
        make.addEventListener("click", closeLibrary);
        libView.replaceChildren(libTabs(), h("div", { class: "empty" }, ICONS.library(), h("b", null, T("No stickers yet")),
          h("div", { class: "muted" }, T("Every sticker you create is kept here, so you can send it again or change it later.")), make));
        return;
      }
      const tiles = items.map((it) => {
        const b = h("button", { class: "ltile", "data-id": it.id, "aria-label": T("Sticker, ") + fmtT(it.info.duracion) + ", " + fmtDate(it.created) },
          it.thumb ? h("img", { src: libUrl(it.thumb), alt: "" }) : h("span", { class: "muted" }, "?"),
          h("span", { class: "len" }, fmtT(it.info.duracion)));
        // Tap: open it. Press and hold: its quick actions.
        let lp = 0, fired = false, x0 = 0, y0 = 0;
        b.addEventListener("pointerdown", (ev) => {
          fired = false; x0 = ev.clientX; y0 = ev.clientY;
          clearTimeout(lp);
          lp = setTimeout(() => { fired = true; buzz("tick"); quickActions(it.id); }, 480);
        });
        b.addEventListener("pointermove", (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) clearTimeout(lp); });
        for (const e of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(e, () => clearTimeout(lp));
        b.addEventListener("contextmenu", (ev) => ev.preventDefault());
        b.addEventListener("click", () => { if (fired) { fired = false; return; } openDetail(it.id); });
        return b;
      });
      libView.replaceChildren(libTabs(),
        h("div", { class: "muted lhead" }, (use.count === 1 ? T("1 sticker · {0} on this phone", fmtB(use.bytes)) : T("{0} stickers · {1} on this phone", use.count, fmtB(use.bytes)))),
        h("div", { class: "lgrid" }, ...tiles),
        tip(T("Tap a sticker to send it again, change it or delete it. Press and hold one for quick actions.")));
    }
    // Opens a sticker from My stickers in the editor, exactly as it was left (what you had stays one Undo away).
    async function editFromLib(rec, onFail) {
      if (G.busy) return;
      try {
        const res = { webp: rec.webp, ogg: rec.ogg, info: rec.info, libId: rec.id };
        const files = await WAAS.lib.files(rec);
        const had = !!S.visual;
        noteNow();
        closeLibrary();
        await restore(rec.project, files);
        showResult(res, paramsKey());
        const pv = rec.project.visual;
        S.lib = { last: rec.id, lastSent: (rec.sent || 0) > 0, lastVisual: pv && (pv.file || (pv.slides && pv.slides[0].file)) };
        setStatus("", 0);
        refresh();
        noteNow();
        body.scrollTop = 0;
        ptoast(T("Opened for editing"), had);
      } catch (e) {
        log("warn", "ui:lib-edit", e);
        if (LIB.open && onFail) onFail(T("Could not open it: ") + friendly(e));
        else ptoast(T("Could not open it: ") + friendly(e));
      }
    }
    // Asks first (an action sheet with the red Delete apart from Cancel).
    function askDelete(rec, onErr) {
      let inPacks = [];
      try { if (packsOn()) inPacks = WAAS.packs.list().filter((p) => p.items.some((x) => x.lib === rec.id)); } catch (e) { /* ignore */ }
      actionSheet(T("Delete this sticker?"), T("It goes from My stickers. Copies already sent in WhatsApp stay.") + (inPacks.length ? " " + T("It stays in your packs.") : ""), [
        { label: T("Delete"), icon: "trash", danger: true, run: async () => {
          try {
            await WAAS.lib.remove(rec.id);
            if (S.lib.last === rec.id) S.lib = { last: null, lastSent: false, lastVisual: null };
            if (S.result && S.result.libId === rec.id) delete S.result.libId;
            buzz("success");
            ptoast(T("Deleted"));
            renderGrid();
          } catch (e) { (onErr || ptoast)(T("Could not delete: ") + friendly(e)); }
        } },
      ]);
    }
    // Press and hold a sticker in the grid: its quick actions.
    async function quickActions(id) {
      let rec;
      try { rec = await WAAS.lib.get(id); } catch (e) { ptoast(friendly(e)); return; }
      if (!LIB.open || LIB.detail) return;
      const res = { webp: rec.webp, ogg: rec.ogg, info: rec.info, libId: rec.id };
      const chat = activeChatName();
      const st = h("div");
      const sent = (ok) => { if (!ok && st.textContent) ptoast(st.textContent); };
      actionSheet(rec.ogg ? T("Sound sticker") : T("Sticker"), fmtDate(rec.created), [
        { label: chat ? T("Send to ") + chat.slice(0, 24) : T("Send to open chat"), icon: "send", disabled: !WAAS.waReady || !chat, run: async () => sent(await sendSticker(res, "abierto", false, st, false)) },
        { label: T("Send to «You», then choose chats…"), icon: "forward", disabled: !WAAS.waReady, run: async () => sent(await sendSticker(res, "propio", true, st, false)) },
        packsOn() ? { label: T("Add to a WhatsApp pack…"), icon: "library", run: () => setTimeout(() => addToPackSheet(rec.id, (txt) => ptoast(txt)), 280) } : null,
        { label: T("Edit again"), icon: "edit", disabled: !rec.editable, run: () => editFromLib(rec) },
        { label: T("Delete…"), icon: "trash", danger: true, run: () => setTimeout(() => askDelete(rec), 280) },
      ].filter(Boolean));
    }
    async function openDetail(id) {
      const gen = ++LIB.gen;
      let rec;
      try { rec = await WAAS.lib.get(id); } catch (e) { ptoast(friendly(e)); renderGrid(); return; }
      if (gen !== LIB.gen) return;
      LIB.detail = rec;
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      const res = { webp: rec.webp, ogg: rec.ogg, info: rec.info, libId: rec.id };
      const img = h("img", { class: "preview big", src: libUrl(rec.webp), alt: T("sticker") });
      const au = rec.ogg ? h("audio", { preload: "auto", src: libUrl(rec.ogg) }) : h("audio");
      const play = h("button", { class: "btn", style: rec.ogg ? "" : "display:none" }, ic("play"), T("Play with sound"));
      play.addEventListener("click", () => {
        const u = img.src; img.src = ""; img.src = u;
        au.currentTime = 0;
        au.play().catch((e) => log("warn", "ui:lib-play", e));
      });
      const i = rec.info;
      const st = h("div", { class: "status" });
      const fail = (txt) => { st.className = "status err"; st.textContent = txt; };
      const chat = activeChatName();
      // One main action (send to the chat you have open), then the rest as a list, and Delete apart.
      const sOpen = h("button", { class: "big" }, ic("send"), T("Send to open chat "), h("span", null, chat ? "(" + chat.slice(0, 28) + ")" : ""));
      const sFwd = sendRow("forward", T("Send to «You», then choose chats…"), T("Opens WhatsApp's Forward window"));
      const edit = sendRow("edit", T("Edit again"), T("Opens it in the editor as you left it"));
      const save = sendRow("save", T("Save files to Downloads"), T("The sticker") + (rec.ogg ? T(" and its sound") : "") + T(", as files"));
      const toPack = packsOn() ? sendRow("library", T("Add to a WhatsApp pack"), T("Into WhatsApp's own sticker tray, with its sound")) : null;
      if (toPack) toPack.addEventListener("click", () => addToPackSheet(rec.id, (txt, err) => { st.className = "status" + (err ? " err" : ""); st.textContent = txt; }));
      const del = sendRow("trash", T("Delete from My stickers"), null);
      del.classList.add("danger");
      sOpen.disabled = !WAAS.waReady || !chat;
      sFwd.disabled = !WAAS.waReady;
      edit.disabled = !rec.editable;
      const notes = [
        !WAAS.waReady ? T("WhatsApp is not connected yet: link your phone to send.") : !chat ? T("No chat is open in WhatsApp: close this panel and open one to use «Send to open chat».") : "",
        !rec.editable ? T("This one can't be edited again: what it was made from was too big to keep.") : "",
      ].filter(Boolean);
      const busyAll = (on) => { for (const b of [sOpen, sFwd, edit, save, del]) b.disabled = on || (b === edit && !rec.editable) || (b === sOpen && (!WAAS.waReady || !chat)) || (b === sFwd && !WAAS.waReady); };
      sOpen.addEventListener("click", async () => { busyAll(true); await sendSticker(res, "abierto", false, st, false); busyAll(false); });
      sFwd.addEventListener("click", async () => { busyAll(true); await sendSticker(res, "propio", true, st, false); busyAll(false); });
      save.addEventListener("click", () => saveFiles(res, "sticker-" + new Date(rec.created).toISOString().slice(0, 16).replace(/[-:T]/g, ""), st));
      edit.addEventListener("click", async () => {
        if (G.busy) return;
        busyAll(true);
        st.className = "status";
        st.textContent = T("Opening…");
        await editFromLib(rec, (txt) => { fail(txt); busyAll(false); });
      });
      del.addEventListener("click", () => askDelete(rec, fail));
      const meta = [fmtDate(rec.created), (rec.sent ? (rec.sent === 1 ? T("sent once") : T("sent {0} times", rec.sent)) : T("not sent yet"))].join(" · ");
      libView.replaceChildren(
        h("div", { class: "lcard result" }, img, h("div", { class: "row", style: "justify-content:center" }, play),
          h("div", { class: "muted" }, `${i.isAnimated === false && !rec.ogg ? T("Still") : fmtT(i.duracion)} · ${i.lado} px · ${fmtB(rec.webp.size + (rec.ogg ? rec.ogg.size : 0))}${rec.ogg ? "" : T(" · no sound")}`),
          h("div", { class: "muted" }, meta)),
        au,
        ...notes.map((t) => h("div", { class: "note", style: "margin-top:12px" }, t)),
        h("div", { style: "margin-top:16px" }, sOpen),
        h("div", { class: "slist", style: "margin-top:12px" }, ...[toPack, sFwd, edit, save].filter(Boolean)), st,
        h("div", { class: "slist", style: "margin-top:22px" }, del));
    }

    // ---------------------------------------------------------------- packs (straight into WhatsApp)
    // Stickers from My stickers grouped into packs that go into WhatsApp's own sticker tray, sounds included
    // (WhatsApp's official way for sticker apps; packs.js makes the files, the app hands them to WhatsApp).
    // Shown only where WhatsApp is installed; adding needs a WhatsApp that takes sticker sounds.
    const PK = { job: null, last: null };
    const packsOn = () => !!(WAAS.packs && WAAS.packs.available());
    const nStickers = (n) => (n === 1 ? T("1 sticker") : T("{0} stickers", n));
    const moreNeeded = (n) => (WAAS.packs.LIM.min - n === 1 ? T("add 1 more") : T("add {0} more", WAAS.packs.LIM.min - n));
    function packStatus(p) {
      const n = p.items.length, where = WAAS.packs.whereIs(p);
      if (n < WAAS.packs.LIM.min) return nStickers(n) + " · " + moreNeeded(n);
      if (where === "yes" || where === "some") return nStickers(n) + " · " + (WAAS.packs.changed(p) ? T("in WhatsApp, changes not sent yet") : T("in WhatsApp"));
      return nStickers(n) + " · " + T("not in WhatsApp yet");
    }
    // A note when WhatsApp is too old for packs with sound (with a button to update it), or null.
    function packSupportNote(sup) {
      if (!sup || sup.sounds) return null;
      const apps = sup.apps || [];
      const up = h("button", { class: "btn", style: "margin-top:10px" }, ic("update"), T("Update WhatsApp"));
      up.addEventListener("click", () => { try { bridge().openStore((apps[0] && apps[0].pkg) || "com.whatsapp"); } catch (e) { log("warn", "ui:pack-store", e); } });
      return h("div", { class: "note", style: "margin-bottom:12px" },
        h("div", null, T("Packs with sound need WhatsApp {0} or newer. This phone has {1}. Update WhatsApp, then come back here.", sup.min, apps.map((a) => a.version).join(", ") || "?")),
        bridge() && bridge().openStore ? up : null);
    }
    // Thumbnails: My stickers' own, or (for a sticker only left in a pack) the pack's copy.
    async function libThumbs() {
      const m = new Map();
      try { for (const it of await WAAS.lib.list()) m.set(it.id, it); } catch (e) { log("warn", "ui:pack-thumbs", e); }
      return m;
    }
    const thumbImg = (packId, item, libs) => {
      const s = libs.get(item.lib);
      if (s && s.thumb) return h("img", { src: libUrl(s.thumb), alt: "" });
      if (item.key) return h("img", { src: "/__waas_shared__/pack/" + packId + "/" + item.key + ".webp", alt: "" });
      return h("span", { class: "spin" }, "?");
    };
    const packIcon = (p, libs) => {
      const it = p.items.find((x) => x.lib === p.tray) || p.items[0];
      return h("span", { class: "pico" }, it ? thumbImg(p.id, it, libs) : ic("library"));
    };
    // A sheet with any content (a name to type, emoji to pick), like the action sheet. Resolves with what run gives.
    function panelSheet(title, msg, build) {
      return new Promise((resolve) => {
        if (AS.close) AS.close();
        let result = null;
        const close = () => {
          if (AS.close !== close) return;
          AS.close = null;
          asheet.classList.remove("on");
          setTimeout(() => { if (!AS.close) { asheet.style.display = "none"; asheet.replaceChildren(); } }, 260);
          resolve(result);
        };
        const done = (v) => { result = v; close(); };
        const card = h("div", { class: "asc" }, h("div", { class: "ash" }, h("b", null, title), msg ? h("span", null, msg) : null), build(done));
        const cancel = h("button", { class: "asb cancel" }, T("Cancel"));
        cancel.addEventListener("click", close);
        const back = h("div", { class: "asback" });
        back.addEventListener("click", close);
        asheet.replaceChildren(back, h("div", { class: "aswrap", role: "dialog", "aria-label": title }, card, cancel));
        asheet.style.display = "";
        AS.close = close;
        requestAnimationFrame(() => requestAnimationFrame(() => asheet.classList.add("on")));
      });
    }
    const nameSheet = (title, value, okLabel) => panelSheet(title, T("WhatsApp shows this name in its sticker tray."), (done) => {
      const inp = h("input", { type: "text", class: "pname", maxLength: 60, value: value || "", enterKeyHint: "done", "aria-label": T("Pack name") });
      const ok = h("button", { class: "asb" }, ic("check"), okLabel);
      const go = () => { const v = inp.value.trim(); if (v) done(v); else inp.focus(); };
      ok.addEventListener("click", go);
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
      setTimeout(() => { inp.focus(); inp.select(); }, 350);
      return h("div", null, h("div", { style: "padding:0 14px 12px" }, inp), ok);
    });
    const emojiSheet = (current) => panelSheet(T("Emoji for this sticker"), T("WhatsApp uses it to find the sticker when you search."), (done) =>
      h("div", { class: "egrid" }, ...WAAS.packs.EMOJI.map((e) => {
        const b = h("button", { class: "eb" + (e === current ? " on" : ""), "aria-label": e }, e);
        b.addEventListener("click", () => done(e));
        return b;
      })));
    function packList() {
      try { return WAAS.packs.list(); } catch (e) { log("warn", "ui:pack-list", e); ptoast(T("Could not open the packs: ") + friendly(e)); return null; }
    }
    function savePack(d) {
      try { return WAAS.packs.save(d); } catch (e) { ptoast(friendly(e)); return null; }
    }
    // Makes a pack (asks its name). Returns it, or null.
    async function newPack(firstLib) {
      const packs = packList();
      if (!packs) return null;
      if (packs.length >= WAAS.packs.LIM.maxPacks) { ptoast(T("You can have up to 10 packs. Delete one to make another.")); return null; }
      const base = T("My sound stickers");
      let name = base;
      for (let k = 2; packs.some((p) => p.name === name); k++) name = base + " " + k;
      name = await nameSheet(T("New pack"), name, T("Make the pack"));
      if (!name) return null;
      const p = savePack({ name, publisher: (authorInput.value || "").trim() || "Audio Stickers", items: firstLib ? [{ lib: firstLib, emoji: WAAS.packs.DEFAULT_EMOJI }] : [], tray: firstLib || null });
      if (p) log("info", "ui:pack-new", { id: p.id, withSticker: !!firstLib });
      return p;
    }

    // Gets the pack ready and gives it to WhatsApp: WhatsApp's own «Add» dialog the first time (or add: true),
    // then updates in place. Resolves with {ok, text}. onProgress(text, fraction) while it works.
    async function syncPack(id, { add = false, onProgress } = {}) {
      if (PK.job) return { ok: false, text: T("Another pack is being prepared. Wait for it to finish.") };
      const ac = new AbortController();
      PK.job = { id, ac, text: T("Getting the stickers ready…"), frac: 0 };
      const tell = () => { if (onProgress) onProgress(PK.job.text, PK.job.frac); paintPackJob(id); };
      tell();
      let out;
      const t0 = performance.now();
      try {
        const p = await WAAS.packs.publish(id, { signal: ac.signal, onProgress: (t, f) => { PK.job.text = t; PK.job.frac = f; tell(); } });
        const where = WAAS.packs.whereIs(p);
        if (add || where === "no" || where === "unknown") {
          PK.job.text = T("Waiting for WhatsApp: tap «Add» there."); PK.job.frac = 1; PK.job.waiting = true; tell();
          const ans = JSON.parse(await netCall("packAdd", id, 30 * 60000));
          const inWa = Object.values(ans.where || {}).some((x) => x === true);
          log(ans.error ? "warn" : "info", "ui:pack-add", { id, added: ans.added, code: ans.code, error: ans.error, where: ans.where, n: p.items.length });
          if (ans.added || (inWa && !ans.error)) { buzz("success"); out = { ok: true, short: T("Added to WhatsApp."), text: T("In WhatsApp. Open a chat there, tap the sticker button and find «{0}»: tap a sticker to send it, with its sound.", p.name) }; }
          else if (ans.error) { buzz("error"); out = { ok: false, text: T("WhatsApp didn't take the pack: {0}", ans.error) }; }
          else out = { ok: false, text: T("Not added. If you didn't cancel it, update WhatsApp and try again.") };
        } else {
          buzz("success");
          out = { ok: true, text: T("Updated in WhatsApp. If you don't see the change yet, close WhatsApp's stickers and open them again.") };
        }
      } catch (e) {
        if (e.name === "AbortError") out = { ok: false, text: T("Stopped. Nothing changed in WhatsApp.") };
        else { log("warn", "ui:pack-sync", e); buzz("error"); out = { ok: false, text: T("Could not prepare the pack: ") + friendly(e) }; }
      }
      log("info", "ui:pack-sync", { id, ok: out.ok, ms: Math.round(performance.now() - t0) });
      PK.job = null;
      PK.last = { id, ...out };
      if (LIB.open && LIB.detail && LIB.detail.pack === id) openPack(id, true);
      return out;
    }
    // The progress of a pack being prepared, on its page (if open).
    function paintPackJob(id) {
      const el = libView.querySelector(".pjob");
      if (!el || !PK.job || PK.job.id !== id) return;
      el.querySelector(".pjt").textContent = PK.job.text;
      el.querySelector(".bar > div").style.width = Math.round(PK.job.frac * 100) + "%";
      el.querySelector("button").style.display = PK.job.waiting ? "none" : "";
    }

    // Adds a sticker of My stickers to a pack (from the sticker's page, its quick actions or the Send step).
    // say(text, isErr): where to tell how it went.
    async function addToPackSheet(libId, say) {
      if (!packsOn()) return;
      let rec, c;
      try { rec = await WAAS.lib.get(libId); c = await WAAS.packs.check(rec); } catch (e) { say(friendly(e), true); return; }
      if (!c.ok) { say(c.why, true); return; }
      const packs = packList();
      if (!packs) return;
      const full = (p) => p.items.length >= WAAS.packs.LIM.max;
      actionSheet(T("Add to a WhatsApp pack"), T("Packs go into WhatsApp's own sticker tray, sounds included."), [
        ...packs.map((p) => {
          const inIt = p.items.some((x) => x.lib === libId);
          return { label: p.name + (inIt ? " ✓" : full(p) ? " · " + T("full") : " (" + p.items.length + ")"), icon: "library", disabled: inIt || full(p), run: () => addToPack(p.id, libId, say) };
        }),
        packs.length < WAAS.packs.LIM.maxPacks ? { label: T("New pack…"), icon: "plus", run: () => setTimeout(async () => { const p = await newPack(libId); if (p) afterAdd(p, say); }, 280) } : null,
      ].filter(Boolean));
    }
    function addToPack(id, libId, say) {
      const p = (packList() || []).find((x) => x.id === id);
      if (!p) return;
      p.items.push({ lib: libId, emoji: WAAS.packs.DEFAULT_EMOJI });
      const saved = savePack({ id, items: p.items });
      if (saved) afterAdd({ ...p, ...saved, where: p.where, pub: p.pub }, say);
    }
    // After a sticker went into a pack: a pack already in WhatsApp is updated there; a new one with enough
    // stickers goes to WhatsApp (its «Add» dialog); a small one says how many more it needs.
    async function afterAdd(p, say) {
      const n = p.items.length, where = WAAS.packs.whereIs(p), sup = WAAS.packs.support();
      log("info", "ui:pack-added-sticker", { id: p.id, n, where });
      if (n < WAAS.packs.LIM.min) {
        say(WAAS.packs.LIM.min - n === 1 ? T("Added to «{0}». Add 1 more sticker, then it can go into WhatsApp.", p.name) : T("Added to «{0}». Add {1} more stickers, then it can go into WhatsApp.", p.name, WAAS.packs.LIM.min - n));
        return;
      }
      if (!sup || !sup.sounds) { say(T("Added to «{0}». Update WhatsApp to put the pack in it (My stickers → Packs).", p.name)); return; }
      say(T("Adding to «{0}»…", p.name));
      const r = await syncPack(p.id, { onProgress: (t) => say(t) });
      say(r.text, !r.ok);
    }

    async function renderPacks() {
      const gen = ++LIB.gen;
      LIB.detail = null;
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      const packs = packList();
      if (!packs) return;
      const sup = WAAS.packs.support();
      const libs = await libThumbs();
      if (gen !== LIB.gen) return;
      const newBtn = h("button", { class: "big" + (packs.length ? " alt" : ""), style: "margin-top:14px" }, ic("plus"), T("New pack"));
      newBtn.disabled = packs.length >= WAAS.packs.LIM.maxPacks;
      newBtn.addEventListener("click", async () => { const p = await newPack(null); if (p) openPack(p.id); });
      if (!packs.length) {
        libView.replaceChildren(libTabs(), packSupportNote(sup) || "", h("div", { class: "empty" }, ICONS.library(), h("b", null, T("Your stickers in WhatsApp")),
          h("div", { class: "muted" }, T("Put your stickers in a pack and add it to WhatsApp: they show in WhatsApp's own sticker tray, sounds included, ready to send from any chat.")),
          newBtn), tip(T("A pack holds 3 to 30 stickers, each up to 10 seconds. You can have up to 10 packs.")));
        return;
      }
      const rows = packs.map((p) => {
        const b = h("button", { class: "srow prow" }, packIcon(p, libs), h("span", { class: "tl" }, p.name, h("small", null, packStatus(p))), lab(h("span", { class: "chev" }), "right"));
        b.addEventListener("click", () => openPack(p.id));
        return b;
      });
      libView.replaceChildren(libTabs(), packSupportNote(sup) || "",
        h("div", { class: "slist" }, ...rows), newBtn,
        tip(T("Packs show in WhatsApp's own sticker tray, sounds included. A pack holds 3 to 30 stickers, each up to 10 seconds.")));
    }

    async function openPack(id, keepScroll) {
      const gen = ++LIB.gen;
      const p = (packList() || []).find((x) => x.id === id);
      if (!p) { renderPacks(); return; }
      const scroll = keepScroll ? libView.scrollTop : 0;
      LIB.detail = { pack: id, name: p.name };
      setHeader();
      const libs = await libThumbs();
      if (gen !== LIB.gen) return;
      libRevoke();
      const sup = WAAS.packs.support(true);
      const L = WAAS.packs.LIM, n = p.items.length, where = WAAS.packs.whereIs(p), inWa = where === "yes" || where === "some";
      const job = PK.job && PK.job.id === id ? PK.job : null;
      const last = PK.last && PK.last.id === id ? PK.last : null;
      PK.last = null;
      // The stickers: tap one for its emoji, the pack's icon, its place, or to take it out.
      const tiles = p.items.map((it, i) => {
        const s = libs.get(it.lib);
        const b = h("button", { class: "ltile", "aria-label": T("Sticker {0}", i + 1) + " " + (it.emoji || "") },
          thumbImg(id, it, libs), h("span", { class: "emo" }, it.emoji || WAAS.packs.DEFAULT_EMOJI),
          s && s.info && (s.info.oggBytes || s.info.soundSha256) ? h("span", { class: "snd", style: "left:auto;right:6px", title: T("With sound") }, ic("speaker")) : null,
          p.tray === it.lib || (!p.tray && i === 0) ? h("span", { class: "len" }, T("icon")) : null,
          !s ? h("span", { class: "len", style: "left:6px;right:auto" }, T("deleted")) : null);
        b.addEventListener("click", () => packItemActions(p, i));
        return b;
      });
      const addBtn = h("button", { class: "big alt", style: "margin-top:12px" }, ic("plus"), T("Add stickers"));
      addBtn.disabled = n >= L.max || !!job;
      addBtn.addEventListener("click", () => pickForPack(id));
      // The main action: put it in WhatsApp, or update it there.
      const st = h("div", { class: "status" + (last && !last.ok ? " err" : "") }, last ? last.short || last.text : "");
      const main = h("button", { class: "big", style: "margin-top:16px" });
      const changed = WAAS.packs.changed(p);
      if (n < L.min) lab(main, "send", T("Add to WhatsApp")), main.disabled = true;
      else if (inWa && !changed) lab(main, "check", T("In WhatsApp")), main.disabled = true;
      else if (inWa) lab(main, "update", T("Update in WhatsApp"));
      else lab(main, "send", T("Add to WhatsApp"));
      if (!sup || !sup.sounds || job) main.disabled = true;
      main.addEventListener("click", () => syncPack(id));
      const other = where === "some" && !changed && sup && sup.sounds ? sendRow("forward", T("Add to the other WhatsApp too"), T("WhatsApp and WhatsApp Business each have their own stickers")) : null;
      if (other) other.addEventListener("click", () => syncPack(id, { add: true }));
      const jobEl = job ? h("div", { class: "pjob" }, h("div", { class: "pjt status" }, job.text), h("div", { class: "bar" }, h("div", { style: "width:" + Math.round(job.frac * 100) + "%" })),
        h("button", { class: "btn", style: "margin-top:10px" + (job.waiting ? ";display:none" : "") }, ic("stop"), T("Stop"))) : null;
      if (jobEl) jobEl.querySelector("button").addEventListener("click", () => job.ac.abort());
      const rename = h("button", { class: "link" }, ic("edit"), T("Rename"));
      rename.addEventListener("click", async () => {
        const name = await nameSheet(T("Rename the pack"), p.name, T("Rename"));
        if (!name || name === p.name) return;
        if (savePack({ id, name })) { log("info", "ui:pack-rename", { id }); openPack(id, true); }
      });
      const del = sendRow("trash", T("Delete pack"), inWa ? T("WhatsApp drops it when it next checks") : null);
      del.classList.add("danger");
      del.disabled = !!job;
      del.addEventListener("click", () => actionSheet(T("Delete this pack?"), inWa ? T("It goes from here, and WhatsApp drops it from its sticker tray when it next checks (you can also remove it there). Your stickers stay in My stickers.") : T("Your stickers stay in My stickers."), [
        { label: T("Delete"), icon: "trash", danger: true, run: () => {
          try { WAAS.packs.remove(id); log("info", "ui:pack-delete", { id, inWa }); buzz("success"); ptoast(T("Pack deleted")); renderPacks(); } catch (e) { ptoast(T("Could not delete: ") + friendly(e)); }
        } },
      ]));
      const notes = [
        n < L.min ? (L.min - n === 1 ? T("Add 1 more sticker: WhatsApp takes packs of 3 to 30.") : T("Add {0} more stickers: WhatsApp takes packs of 3 to 30.", L.min - n)) : "",
        p.items.some((it) => !libs.get(it.lib)) ? T("A sticker marked «deleted» was removed from My stickers. The pack keeps its copy; if adding the pack fails, take it out.") : "",
      ].filter(Boolean);
      libView.replaceChildren(
        packSupportNote(sup) || "",
        h("div", { class: "lcard phead" }, packIcon(p, libs), h("div", { class: "grow" }, h("b", null, p.name), h("div", { class: "muted" }, packStatus(p))), rename),
        n ? h("div", { class: "lgrid", style: "margin-top:14px" }, ...tiles) : h("div", { class: "muted", style: "margin:16px 4px 0" }, T("No stickers in this pack yet.")),
        addBtn,
        ...notes.map((t) => h("div", { class: "note", style: "margin-top:12px" }, t)),
        main, jobEl || "", st,
        other ? h("div", { class: "slist", style: "margin-top:12px" }, other) : "",
        tip(inWa ? T("To send one, open a chat in WhatsApp, tap the sticker button, pick this pack and tap a sticker. It plays with its sound in the chat.")
          : T("Tap a sticker to change its emoji, make it the pack's icon or take it out.")),
        h("div", { class: "slist", style: "margin-top:22px" }, del));
      libView.scrollTop = scroll;
    }
    // A sticker of a pack: emoji, icon, place, or out (out can be undone).
    function packItemActions(p, i) {
      if (PK.job && PK.job.id === p.id) return;
      const it = p.items[i], n = p.items.length;
      const change = (items, tray, what) => {
        const d = { id: p.id, items };
        if (tray !== undefined) d.tray = tray;
        if (savePack(d)) { log("info", "ui:pack-edit", { id: p.id, what }); openPack(p.id, true); return true; }
        return false;
      };
      const move = (d) => { const items = p.items.slice(); items.splice(i + d, 0, items.splice(i, 1)[0]); change(items, undefined, "move"); };
      actionSheet(T("Sticker {0} of {1}", i + 1, n), null, [
        { label: T("Change emoji ({0})", it.emoji || WAAS.packs.DEFAULT_EMOJI), icon: "tag", run: () => setTimeout(async () => {
          const e = await emojiSheet(it.emoji);
          if (e && e !== it.emoji) change(p.items.map((x, k) => (k === i ? { ...x, emoji: e } : x)), undefined, "emoji");
        }, 280) },
        { label: T("Make it the pack's icon"), icon: "photo", disabled: p.tray === it.lib || (!p.tray && i === 0), run: () => change(p.items, it.lib, "icon") },
        { label: T("Move earlier"), icon: "left", disabled: i === 0, run: () => move(-1) },
        { label: T("Move later"), icon: "right", disabled: i === n - 1, run: () => move(1) },
        { label: T("Take it out of the pack"), icon: "trash", danger: true, run: () => {
          const inWa = ["yes", "some"].includes(WAAS.packs.whereIs(p));
          if (inWa && n <= WAAS.packs.LIM.min) { ptoast(T("A pack in WhatsApp needs at least 3 stickers. Add another first, or delete the pack.")); return; }
          const before = p.items.slice(), tray = p.tray;
          if (change(p.items.filter((_, k) => k !== i), p.tray === it.lib ? null : undefined, "remove"))
            ptoast(T("Taken out of the pack"), () => { if (savePack({ id: p.id, items: before, tray })) openPack(p.id, true); });
        } },
      ]);
    }
    // Choose stickers of My stickers to add to a pack.
    async function pickForPack(id) {
      const gen = ++LIB.gen;
      const p = (packList() || []).find((x) => x.id === id);
      if (!p) { renderPacks(); return; }
      LIB.detail = { pick: id, name: p.name };
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      let items;
      try { items = await WAAS.lib.list(); } catch (e) { ptoast(friendly(e)); openPack(id); return; }
      if (gen !== LIB.gen) return;
      const inPack = new Set(p.items.map((x) => x.lib));
      const room = WAAS.packs.LIM.max - p.items.length;
      const sel = [];
      const go = h("button", { class: "big", style: "margin-top:14px" });
      const sync = () => {
        lab(go, "plus", sel.length === 1 ? T("Add 1 sticker") : T("Add {0} stickers", sel.length));
        go.disabled = !sel.length;
      };
      sync();
      if (!items.length) {
        libView.replaceChildren(h("div", { class: "empty" }, ICONS.library(), h("b", null, T("No stickers yet")), h("div", { class: "muted" }, T("Make a sticker first: every sticker you create is kept in My stickers."))));
        return;
      }
      const why = new Map();
      const tiles = items.map((it) => {
        const mark = h("span", { class: "pick" }, ic("check"));
        const b = h("button", { class: "ltile" + (inPack.has(it.id) ? " inpack" : ""), "data-id": it.id, "aria-label": T("Sticker, ") + fmtT(it.info.duracion) },
          it.thumb ? h("img", { src: libUrl(it.thumb), alt: "" }) : h("span", { class: "muted" }, "?"), h("span", { class: "len" }, fmtT(it.info.duracion)), mark);
        b.addEventListener("click", () => {
          if (inPack.has(it.id)) { ptoast(T("Already in this pack")); return; }
          if (why.has(it.id)) { ptoast(why.get(it.id)); return; }
          const k = sel.indexOf(it.id);
          if (k >= 0) sel.splice(k, 1);
          else if (sel.length >= room) { ptoast(T("A pack holds up to 30 stickers.")); return; }
          else sel.push(it.id);
          b.classList.toggle("sel", k < 0);
          sync();
        });
        // Stickers that can't go in a pack (too long) say so.
        WAAS.lib.get(it.id).then((rec) => WAAS.packs.check(rec)).then((c) => {
          if (c.ok || gen !== LIB.gen) return;
          why.set(it.id, c.why);
          b.classList.add("cant");
        }).catch(() => {});
        return b;
      });
      go.addEventListener("click", () => {
        const fresh = (packList() || []).find((x) => x.id === id);
        if (!fresh) return;
        const items2 = fresh.items.concat(sel.filter((x) => !fresh.items.some((y) => y.lib === x)).map((lib) => ({ lib, emoji: WAAS.packs.DEFAULT_EMOJI })));
        if (!savePack({ id, items: items2 })) return;
        log("info", "ui:pack-pick", { id, added: sel.length, n: items2.length });
        const where = WAAS.packs.whereIs(fresh), sup = WAAS.packs.support();
        openPack(id);
        if ((where === "yes" || where === "some") && items2.length >= WAAS.packs.LIM.min && sup && sup.sounds) syncPack(id);
        else ptoast(items2.length >= WAAS.packs.LIM.min ? T("Added. Now tap «Add to WhatsApp».") : T("Added"));
      });
      libView.replaceChildren(
        h("div", { class: "muted lhead" }, T("Tap the stickers to add to «{0}» (room for {1} more).", p.name, room)),
        h("div", { class: "lgrid" }, ...tiles), go,
        tip(T("Stickers longer than 10 seconds can't go in a pack: WhatsApp doesn't take them.")));
    }

    // ---- stickers in the open chat: pick one to remix (its picture and sound open in the editor)
    // Downloads are shared between the grid and the sticker's page; the sound only when needed.
    function chatFiles(item, sound) {
      const c = LIB.chat.get(item.key) || {};
      if (!c.pic) c.pic = WAAS.wa.stickerFiles(item, { sound: false });
      if (sound && item.sound && !c.all) c.all = WAAS.wa.stickerFiles(item, { sound: true });
      for (const k of ["pic", "all"]) if (c[k]) c[k].catch(() => { const cur = LIB.chat.get(item.key); if (cur && cur[k] === c[k]) delete cur[k]; });
      LIB.chat.set(item.key, c);
      return sound && item.sound ? c.all : c.pic;
    }
    function renderChat() {
      const gen = ++LIB.gen;
      LIB.detail = null;
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      const empty = (title, txt) => libView.replaceChildren(libTabs(), h("div", { class: "empty" }, ICONS.library(), h("b", null, title), h("div", { class: "muted" }, txt)));
      const chat = activeChatName();
      if (!WAAS.waReady) return empty(T("WhatsApp is not connected yet"), T("Link your phone first. Then open a chat with a sticker you like, and come back here to remix it."));
      if (!chat) return empty(T("No chat is open"), T("Close this panel, open the chat with the sticker you want to remix, then come back here."));
      let items;
      try { items = WAAS.wa.chatStickers(); } catch (e) { log("warn", "ui:remix-list", e); return empty("Could not read this chat", friendly(e)); }
      if (!items.length) return empty(T("No stickers in this chat yet"), T("Only the messages WhatsApp has loaded are searched: scroll up in «{0}» to load older ones, or open another chat.", chat.slice(0, 28)));
      const withSound = items.filter((x) => x.sound).length;
      const tiles = items.map((it) => {
        const spin = h("span", { class: "spin" }, "…");
        const b = h("button", { class: "ltile", "aria-label": (it.sound ? T("Sound sticker") : T("Sticker")) + (it.fromMe ? T(", sent by you") : ", received") },
          spin, it.sound ? h("span", { class: "snd", title: T("With sound") }, ic("speaker")) : null, it.seconds ? h("span", { class: "len" }, fmtT(it.seconds)) : null);
        b.addEventListener("click", () => openChatDetail(it));
        b._load = async () => {
          try {
            const f = await chatFiles(it, false);
            if (gen !== LIB.gen) return;
            spin.replaceWith(h("img", { src: libUrl(f.webp), alt: "" }));
          } catch (e) { if (gen === LIB.gen) spin.textContent = "!"; }
        };
        return b;
      });
      libView.replaceChildren(libTabs(),
        h("div", { class: "muted lhead" }, (items.length === 1 ? T("1 sticker in «{0}»", chat.slice(0, 28)) : T("{0} stickers in «{1}»", items.length, chat.slice(0, 28))) + (withSound ? T(" · {0} with sound", withSound) : "")),
        h("div", { class: "lgrid" }, ...tiles),
        tip(T("Tap one to remix it: its picture and sound open in the editor, ready for your own twist. Scroll up in the chat to find older ones.")));
      // A few at a time, newest first.
      (async () => {
        let i = 0;
        const worker = async () => { while (i < tiles.length && gen === LIB.gen) await tiles[i++]._load(); };
        await Promise.all([worker(), worker(), worker()]);
      })();
    }
    async function openChatDetail(it) {
      const gen = ++LIB.gen;
      LIB.detail = { chat: it };
      setHeader();
      libRevoke();
      libView.scrollTop = 0;
      const img = h("img", { class: "preview", alt: T("sticker") });
      const au = h("audio", { preload: "auto" });
      const play = h("button", { class: "btn" }, ic("play"), it.sound ? T("Play with sound") : T("Play"));
      const st = h("div", { class: "status" }, T("Downloading…"));
      const remixBtn = h("button", { class: "big" }, T("Remix it"));
      const keepBtn = h("button", { class: "big alt" }, T("Keep in My stickers"));
      remixBtn.disabled = keepBtn.disabled = true;
      keepBtn.style.display = it.sound ? "" : "none";
      play.addEventListener("click", () => {
        const u = img.src; img.src = ""; img.src = u;
        if (au.src) { au.currentTime = 0; au.play().catch((e) => log("warn", "ui:remix-play", e)); }
      });
      const who = it.fromMe ? T("Sent by you") : T("Received");
      libView.replaceChildren(
        h("div", { class: "result", style: "margin-top:4px" }, img, h("div", { class: "row", style: "justify-content:center" }, play),
          h("div", { class: "muted" }, [it.sound ? T("Sound sticker") : T("Sticker without sound"), it.seconds ? fmtT(it.seconds) : "", it.t ? who + " " + fmtDate(it.t).replace(/^(Today|Yesterday)/, (x) => x.toLowerCase()) : who].filter(Boolean).join(" · "))),
        au,
        h("div", { class: "stack", style: "margin-top:14px" }, remixBtn, keepBtn), st,
        h("div", { class: "muted", style: "margin-top:12px" }, it.sound
          ? T("«Remix it» opens its picture and sound in the editor: add effects, extra sounds or text, change the picture or the sound, then create your own version.")
          : T("This sticker has no sound. «Remix it» opens its picture in the editor so you can give it one.")));
      let files;
      try {
        files = await chatFiles(it, true);
      } catch (e) {
        if (gen !== LIB.gen) return;
        log("warn", "ui:remix-download", e);
        st.className = "status err";
        st.textContent = T("Could not download it: ") + friendly(e) + T(". Open the sticker in the chat once (so WhatsApp downloads it) and try again.");
        return;
      }
      if (gen !== LIB.gen) return;
      img.src = libUrl(files.webp);
      if (files.ogg) au.src = libUrl(files.ogg);
      st.textContent = "";
      remixBtn.disabled = false;
      keepBtn.disabled = false;
      remixBtn.addEventListener("click", () => remixSticker(it, files, st));
      keepBtn.addEventListener("click", async () => {
        keepBtn.disabled = true;
        try {
          const sec = it.seconds || (files.ogg ? (await WAAS.probeAudio(files.ogg)).duration : 0);
          const bmp = await createImageBitmap(files.webp);
          const side = bmp.width; bmp.close();
          await WAAS.lib.add({ webp: files.webp, ogg: files.ogg, info: { duracion: sec, lado: side, isAnimated: !!it.animated, segundosAudio: Math.max(1, Math.round(sec)), tipo: "remix" }, project: null });
          ptoast(T("Kept in My stickers"));
          lab(keepBtn, "check", T("In My stickers"));
        } catch (e) {
          keepBtn.disabled = false;
          st.className = "status err";
          st.textContent = T("Could not keep it: ") + friendly(e);
        }
      });
    }
    // Opens a chat sticker in the editor as a new project: its picture, its whole sound, no effects.
    async function remixSticker(it, files, st) {
      if (G.busy) return;
      st.className = "status";
      st.textContent = T("Opening…");
      try {
        const had = !!S.visual;
        noteNow(); // what you had stays one «Undo» away
        closeLibrary();
        const stamp = it.t || Date.now();
        const tag = new Date(stamp).toISOString().slice(0, 16).replace(/[-:T]/g, "");
        S.fx = FX.normalize({});
        topInput.value = botInput.value = "";
        S.afx = AFX.normalize({});
        S.layers = [];
        S.bgVol = 1;
        LAY.sel = null;
        S.fit = "auto";
        await setVisual(new File([files.webp], `remix-${tag}.webp`, { type: "image/webp", lastModified: stamp }));
        if (files.ogg) {
          S.audioMode = "file";
          await setAudioFile(new File([files.ogg], `remix-${tag}.ogg`, { type: "audio/ogg", lastModified: stamp }), "file");
          if (aTrim.loaded) aTrim.setRange(0, aTrim.dur);
        }
        S.lib = { last: null, lastSent: false, lastVisual: null };
        refresh();
        noteNow();
        body.scrollTop = 0;
        log("info", "ui:remix", { sound: !!files.ogg, webpBytes: files.webp.size, kind: S.visual && S.visual.kind });
        ptoast(T("Ready to remix"), had);
      } catch (e) {
        log("warn", "ui:remix", e);
        ptoast(T("Could not open it: ") + friendly(e));
      }
    }
    libBtn.addEventListener("click", () => openLibrary("mine"));
    // Back inside My stickers: from choosing stickers to the pack, from a sticker or a pack to the grid, then out.
    const libBack = () => (LIB.detail && LIB.detail.pick ? openPack(LIB.detail.pick) : LIB.detail ? renderGrid() : closeLibrary());
    backBtn.addEventListener("click", () => (SET.open ? closeSettings() : libBack()));

    // Is the element (mostly) out of view inside the scrolling body?
    const offScreen = (el) => {
      const b = body.getBoundingClientRect(), r = el.getBoundingClientRect();
      return r.bottom < b.top + 8 || r.top > b.bottom - 24;
    };
    let dockMode = "";
    const updateDock = () => {
      if (LIB.open || SET.open) { dockMode = ""; dock.style.display = "none"; return; }
      const busy = G.busy && WAAS.activeRun && /^create/.test(WAAS.activeRun);
      const p = S.visual ? params() : { missing: true };
      const stale = !!S.result && S.resultKey !== paramsKey();
      let mode = "";
      if (busy) mode = offScreen(createBtn) ? "busy" : "";
      else if (S.result && !stale) mode = offScreen(sendSection.querySelector("h2")) && offScreen(sendOpenBtn) ? "send" : "";
      else if (!p.missing) mode = offScreen(createBtn) ? "create" : "";
      dockMode = mode;
      dock.style.display = mode ? "" : "none";
      if (!mode) return;
      dockBtn.style.display = mode === "busy" ? "none" : "";
      dockBar.style.display = mode === "busy" ? "" : "none";
      if (mode === "busy") {
        dockTxt.replaceChildren(h("b", null, T("Creating…")), status.textContent);
        dockBarIn.style.width = barIn.style.width;
      } else if (mode === "send") {
        dockTxt.replaceChildren(h("b", null, T("Sticker ready")), T("Send it or save it"));
        lab(dockBtn, "send", T("Send"));
      } else {
        dockTxt.replaceChildren(h("b", null, stale ? T("You changed something") : T("Ready to create")), T("Sticker {0}", fmtT(stickerLength(p))));
        dockBtn.textContent = stale ? T("Create again") : T("Create sticker");
      }
    };
    dockBtn.addEventListener("click", () => {
      if (dockMode === "send") sendSection.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (dockMode === "create") {
        createBtn.scrollIntoView({ behavior: "smooth", block: "center" });
        createBtn.click();
      }
    });
    // Tab rows that scroll sideways fade at the edge that has more tabs.
    const fadeTabs = () => {
      for (const tb of sheet.querySelectorAll(".tabs")) {
        tb.classList.toggle("fl", tb.scrollLeft > 4);
        tb.classList.toggle("fr", tb.scrollLeft + tb.clientWidth < tb.scrollWidth - 4);
      }
    };
    for (const tb of sheet.querySelectorAll(".tabs")) tb.addEventListener("scroll", fadeTabs, { passive: true });
    let scrollRaf = 0;
    body.addEventListener("scroll", () => { if (!scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; updateDock(); sheet.classList.toggle("scrolled", body.scrollTop > 4);
      // The square is pinned at the top: a thin line under it says so.
      const sr = stage.getBoundingClientRect(), br = body.getBoundingClientRect();
      sheet.classList.toggle("stuck", !!stage.offsetParent && body.scrollTop > 4 && Math.abs(sr.top - br.top) < 1.5); }); }, { passive: true });
    libView.addEventListener("scroll", () => sheet.classList.toggle("scrolled", libView.scrollTop > 4), { passive: true });
    setView.addEventListener("scroll", () => sheet.classList.toggle("scrolled", setView.scrollTop > 4), { passive: true });
    // Segmented controls: the raised thumb slides under the chosen button. Switches tell screen readers their state.
    const syncSegs = () => {
      for (const sg of root.querySelectorAll(".seg")) {
        if (!sg.offsetParent) continue;
        const on = sg.querySelector(":scope > button.on");
        const first = !sg.classList.contains("synced");
        if (first) sg.classList.add("still");
        if (on && on.offsetWidth) {
          sg.style.setProperty("--sx", on.offsetLeft + "px");
          sg.style.setProperty("--sw", on.offsetWidth + "px");
          sg.style.setProperty("--so", "1");
        } else sg.style.setProperty("--so", "0");
        sg.classList.add("synced");
        if (first) requestAnimationFrame(() => requestAnimationFrame(() => sg.classList.remove("still")));
      }
      for (const b of root.querySelectorAll(".tgl")) b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
    };
    window.addEventListener("resize", () => requestAnimationFrame(syncSegs));
    if (WAAS.theme) WAAS.theme.onChange(() => { refresh(); requestAnimationFrame(() => { aTrim.drawWave(); vTrim.drawWave(); }); });

    // ---------------------------------------------------------------- project: snapshot, undo / redo
    // A project is everything you set up, as plain data (files by id). Undo/redo and the library use it.
    const FILES = new Map();                 // id -> File
    const FILE_IDS = new WeakMap();          // File -> id
    let fileSeq = 0;
    const fid = (f) => {
      if (!f) return null;
      let id = FILE_IDS.get(f);
      if (!id) { id = "f" + Date.now().toString(36) + (++fileSeq); FILE_IDS.set(f, id); }
      FILES.set(id, f);
      return id;
    };
    const r3 = (x) => Math.round(x * 1000) / 1000;
    function snapshot() {
      const v = S.visual;
      return {
        v: 1,
        visual: !v ? null : v.kind === "slides"
          ? { kind: "slides", sel: v.sel, slides: slideList().map((x) => ({ file: fid(x.file), crop: { z: r3(x.crop.z), cx: r3(x.crop.cx), cy: r3(x.crop.cy) }, parts: x.parts.length ? JSON.parse(JSON.stringify(x.parts)) : null })) }
          : { kind: v.kind, file: fid(v.file), edge: v.edge ? { base: fid(v.edge.base), orig: fid(v.edge.orig), outline: v.edge.outline, shadow: !!v.edge.shadow, box: v.edge.box || null, bw: v.edge.bw || 0, bh: v.edge.bh || 0, ...(v.edge.auto ? { auto: fid(v.edge.auto), abox: v.edge.abox } : {}) } : null,
            ...(v.matte ? { matte: { file: fid(v.matte.file), outline: v.matte.outline, shadow: !!v.matte.shadow } } : {}) },
        parts: v && v.kind === "image" && S.parts.length ? JSON.parse(JSON.stringify(S.parts)) : null,
        slides: v && v.kind === "slides" ? { ...S.slideOpts } : null,
        crop: v ? { z: r3(S.crop.z), cx: r3(S.crop.cx), cy: r3(S.crop.cy) } : null,
        vtrim: v && v.kind === "video" && vTrim.loaded ? [r3(vTrim.start), r3(vTrim.end)] : null,
        fx: v ? S.fx : null,
        audioMode: S.audioMode,
        silentLen: S.silentLen || 0,
        audio: S.audioFile ? { file: fid(S.audioFile), from: S.audioFileFrom, trim: aTrim.loaded ? [r3(aTrim.start), r3(aTrim.end)] : null } : null,
        afx: S.afx,
        fit: S.fit,
        layers: S.layers.map((x) => ({ id: x.id, file: fid(x.file), name: x.name, at: x.at, start: x.start, len: x.len, vol: x.vol })),
        bgVol: S.bgVol,
      };
    }
    // Puts a snapshot back. files: extra id -> File (projects from the library).
    async function restore(snap, files) {
      if (files) for (const [id, f] of Object.entries(files)) { FILES.set(id, f); FILE_IDS.set(f, id); }
      ceClose();
      H.restoring = true;
      const tab = S.tab; // reloading the picture must not move you to another tab
      try {
        stopAll(); vTrim.stop(); aTrim.stop();
        if (R.mr) stopRecording(true);
        const sv = snap.visual;
        if (sv && sv.kind === "slides") {
          const files = sv.slides.map((x) => FILES.get(x.file)).filter(Boolean);
          const cur = S.visual && S.visual.kind === "slides" ? S.visual.slides : null;
          // Same photos (maybe reordered): rearrange; otherwise read them again.
          const pool = cur ? new Map(cur.map((x) => [fid(x.file), x])) : null;
          if (pool && sv.slides.every((x) => pool.has(x.file)) && pool.size >= sv.slides.length) {
            S.visual.slides = sv.slides.map((x) => pool.get(x.file));
          } else if (files.length > 1) await setSlides(files, { own: true });
          else if (files.length === 1) await setVisual(files[0], { own: true });
          if (S.visual && S.visual.kind === "slides") {
            S.visual.slides.forEach((x, i) => { if (sv.slides[i]) { x.crop = { ...sv.slides[i].crop }; x.parts = PARTS.normalize(sv.slides[i].parts || []); } });
            showSlide(Math.min(sv.sel || 0, S.visual.slides.length - 1), false);
          }
          if (snap.slides) S.slideOpts = { ...S.slideOpts, ...snap.slides };
        } else {
          const vf = sv ? FILES.get(sv.file) : null;
          if (!vf) { if (S.visual) await setVisual(null); }
          else if (!S.visual || S.visual.kind === "slides" || fid(S.visual.file) !== sv.file) await setVisual(vf, { own: true });
          if (S.visual && S.visual.kind === "image") {
            const se = sv.edge, base = se && FILES.get(se.base);
            S.visual.edge = base ? { base, orig: (se.orig && FILES.get(se.orig)) || null, outline: se.outline, shadow: !!se.shadow, box: se.box || null, bw: se.bw || 0, bh: se.bh || 0, auto: (se.auto && FILES.get(se.auto)) || null, abox: se.abox || null } : null;
            if (S.visual.edge) S.visual.alpha = true;
          }
          // A cut-out GIF or video: its masks come back from their file.
          if (isMoving(S.visual)) {
            const sm = sv.matte, mf = sm && FILES.get(sm.file);
            let mt = null;
            if (mf) {
              try { mt = { file: mf, M: await WAAS.matte.fromFile(mf), outline: sm.outline, shadow: !!sm.shadow }; } catch (e) { log("warn", "ui:matte-restore", e); }
            }
            S.visual.matte = mt;
            showMatte();
          }
        }
        if (S.visual) {
          if (snap.vtrim && vTrim.loaded) vTrim.setRange(snap.vtrim[0], snap.vtrim[1]);
          S.fx = FX.normalize(snap.fx || {});
          topInput.value = S.fx.top || "";
          botInput.value = S.fx.bottom || "";
          if (snap.crop && S.visual.kind !== "slides") S.crop = { ...snap.crop };
          S.parts = S.visual.kind === "image" ? PARTS.normalize(snap.parts || []) : S.visual.kind === "slides" ? S.visual.slides[S.visual.sel].parts || [] : [];
          if (PT.sel >= S.parts.length) PT.sel = S.parts.length - 1;
          PT.mode = null; PT.shape = null; PT.drag = null; PT.rec = null; PT.ptrs.clear(); PT.overKey = ""; PT.srcKey = "";
        }
        const af = snap.audio ? FILES.get(snap.audio.file) : null;
        if (!af) { if (S.audioFile) await setAudioFile(null); }
        else if (!S.audioFile || fid(S.audioFile) !== snap.audio.file || S.audioFileFrom !== snap.audio.from) await setAudioFile(af, snap.audio.from, { own: true });
        if (af && snap.audio.trim && aTrim.loaded) aTrim.setRange(snap.audio.trim[0], snap.audio.trim[1]);
        S.audioMode = snap.audioMode;
        S.silentLen = snap.silentLen || 0;
        S.afx = AFX.normalize(snap.afx || {});
        S.fit = snap.fit || "auto";
        S.layers = (snap.layers || []).filter((x) => FILES.get(x.file)).map((x) => ({ ...x, file: FILES.get(x.file) }));
        S.bgVol = snap.bgVol == null ? 1 : snap.bgVol;
        if (LAY.adding) setAdding(null);
        if (S.visual) S.tab = tab;
        vTrim.setMuted(S.audioMode !== "own");
        requestAnimationFrame(() => { applyCrop(); drawCap(); tilesSoon(); });
      } finally {
        H.restoring = false;
        refresh();
      }
    }

    // Every sticker you create goes to My stickers with its project. Creating again right after a tweak
    // updates that entry instead of piling up near-copies, unless it was already sent.
    async function keepInLibrary(res) {
      if (!WAAS.lib) return;
      try {
        const snap = snapshot();
        const files = {};
        const edge = snap.visual && snap.visual.edge, matte = snap.visual && snap.visual.matte;
        const refs = [snap.audio, ...(snap.visual && snap.visual.slides ? snap.visual.slides : [snap.visual]), ...snap.layers,
          ...(edge ? [{ file: edge.base }, { file: edge.orig }, { file: edge.auto }] : []), ...(matte ? [matte] : [])];
        for (const ref of refs) if (ref && FILES.get(ref.file)) files[ref.file] = FILES.get(ref.file);
        const vis = snap.visual && (snap.visual.file || snap.visual.slides[0].file);
        const replace = S.lib.last && !S.lib.lastSent && S.lib.lastVisual === vis ? S.lib.last : null;
        const id = await WAAS.lib.add({ webp: res.webp, ogg: res.ogg, info: res.info, project: snap, files, replace });
        res.libId = id;
        S.lib = { last: id, lastSent: false, lastVisual: vis };
        ptoast(replace ? T("Updated in My stickers") : T("Saved to My stickers"));
      } catch (e) {
        log("warn", "ui:lib-save", e);
        ptoast(T("Could not keep it in My stickers: ") + friendly(e));
      }
    }

    // History: a snapshot is kept once things settle (not in the middle of a drag or while busy).
    const H = { stack: [], idx: -1, timer: 0, restoring: false, down: false };
    const GROUPS = [["visual", "picture"], ["slides", "slideshow"], ["crop", "framing"], ["vtrim", "video trim"], ["parts", "moving parts"], ["fx", "effects"], ["audioMode", "sound source"], ["silentLen", "length"],
      ["audio", "sound"], ["afx", "sound effects"], ["fit", "length"], ["layers", "extra sounds"], ["bgVol", "background volume"]];
    const whatChanged = (a, b) => {
      const ma = a.visual && a.visual.matte, mb = b.visual && b.visual.matte;
      if (a.visual && b.visual && a.visual.file === b.visual.file && JSON.stringify(ma) !== JSON.stringify(mb))
        return ma && mb && ma.file === mb.file ? "outline and shadow" : "cut-out";
      const ea = a.visual && a.visual.edge, eb = b.visual && b.visual.edge;
      if (a.visual && b.visual && JSON.stringify(ea) !== JSON.stringify(eb) && ((ea && eb && ea.base === eb.base) || (ea && ea.orig === b.visual.file) || (eb && eb.orig === a.visual.file) || (ea && eb && ea.orig && ea.orig === eb.orig)))
        return ea && eb && ea.base === eb.base ? "outline and shadow" : "cut-out";
      if (a.visual && b.visual && a.visual.kind === "slides" && b.visual.kind === "slides") {
        const still = (v) => JSON.stringify({ ...v, slides: v.slides.map((x) => ({ ...x, parts: null })) });
        if (still(a.visual) === still(b.visual) && JSON.stringify(a.visual) !== JSON.stringify(b.visual)) return "moving parts";
      }
      const g = GROUPS.find(([k]) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      return g ? g[1] : "change";
    };
    function noteNow() {
      clearTimeout(H.timer);
      if (H.restoring || G.busy) return;
      const snap = snapshot(), key = JSON.stringify(snap);
      if (H.idx >= 0 && H.stack[H.idx].key === key) return;
      H.stack.splice(H.idx + 1);
      H.stack.push({ snap, key });
      if (H.stack.length > 100) H.stack.shift();
      H.idx = H.stack.length - 1;
      undoButtons();
    }
    const noteSoon = () => {
      if (H.restoring) return;
      clearTimeout(H.timer);
      H.timer = setTimeout(() => (H.down ? noteSoon() : noteNow()), 500);
    };
    sheet.addEventListener("pointerdown", () => { H.down = true; }, true);
    for (const e of ["pointerup", "pointercancel"]) window.addEventListener(e, () => { if (H.down) { H.down = false; noteSoon(); } }, true);
    const undoButtons = () => {
      if (CE.on) { undoBtn.disabled = CE.closing || !CE.undo.length; redoBtn.disabled = CE.closing || !CE.redo.length; return; }
      undoBtn.disabled = G.busy || H.restoring || H.idx <= 0;
      redoBtn.disabled = G.busy || H.restoring || H.idx >= H.stack.length - 1;
    };
    async function step(d) {
      if (CE.on) { ceStep(d); return; } // adjusting the cut-out: its own steps
      if (G.busy || H.restoring) return;
      noteNow(); // anything not yet kept becomes the newest entry first
      const to = H.idx + d;
      if (to < 0 || to >= H.stack.length) return;
      const from = H.stack[H.idx].snap;
      H.idx = to;
      undoButtons();
      const target = H.stack[to].snap;
      await restore(target);
      // Restoring may round things (a trim clamped to a shorter file): keep the entry as it really is.
      H.stack[to] = { snap: snapshot(), key: JSON.stringify(snapshot()) };
      ptoast((d < 0 ? T("Undone: ") : T("Redone: ")) + T(whatChanged(from, target)));
      undoButtons();
    }
    undoBtn.addEventListener("click", () => step(-1));
    redoBtn.addEventListener("click", () => step(1));

    // ---------------------------------------------------------------- refresh
    refreshers.add(() => {
      const busy = G.busy;
      const v = S.visual;
      picBtn.disabled = busy;
      picBtn.textContent = v ? T("Change") : T("Choose photo, GIF or video");
      picBtn.title = v ? (v.kind === "slides" ? T("Choose other pictures") : T("Change picture")) : "";
      picSection.classList.toggle("has", !!v);
      hero.style.display = v ? "none" : "";
      if (v) recentBox.style.display = "none";
      else if (!RECENT.done) loadRecent();
      picTip.style.display = v ? "none" : "";
      slideBox.style.display = v && v.kind === "slides" ? "" : "none";
      toSlidesLink.style.display = v && v.kind === "image" ? "" : "none";
      remixLink.style.display = !v && WAAS.waReady && activeChatName() ? "" : "none";
      remixLink.disabled = busy;
      toSlidesLink.disabled = busy;
      renderStrip();
      if (v && v.kind === "slides") picInfo.textContent = T("Slideshow · {0} photos", v.slides.length);
      framing.style.display = v ? "" : "none";
      fitBtn.classList.toggle("on", !!v && sameCrop(S.crop, FIT()));
      fillBtn.classList.toggle("on", !!v && sameCrop(S.crop, FILL()));
      fitBtn.disabled = fillBtn.disabled = busy;
      if (v) {
        const fx = fxNow();
        const avail = tabsFor(v.kind);
        if (!avail.includes(S.tab)) S.tab = avail[0];
        const has = { crop: fx.mirror || fx.flipV, filters: fx.filter !== "none", animate: fx.motion !== "none" || fx.fadeIn || fx.fadeOut || fx.fadeBW, text: FX.hasText(fx), speed: FX.hasTime(fx),
          cut: !!(v.matte || (v.edge && (v.edge.orig || v.edge.outline !== "none" || v.edge.shadow))), parts: PARTS.active(allParts()) };
        for (const [id, b] of Object.entries(tabBtns)) {
          b.style.display = avail.includes(id) ? "" : "none";
          b.classList.toggle("on", S.tab === id);
          b.classList.toggle("has", !!has[id]);
          panes[id].style.display = S.tab === id ? "" : "none";
        }
        mirrorBtn.classList.toggle("on", fx.mirror);
        flipBtn.classList.toggle("on", fx.flipV);
        for (const x of tiles) x.b.classList.toggle("on", fx.filter === x.f.id);
        for (const x of motionBtns) x.b.classList.toggle("on", fx.motion === x.id);
        for (const x of fadeBtns) x.b.classList.toggle("on", fx[x.k]);
        for (const x of speedBtns) x.b.classList.toggle("on", fx.speed === x.v);
        for (const x of dirBtns) x.b.classList.toggle("on", fx.dir === x.id);
        pulseNote.textContent = fx.motion === "pulse" ? (soundPeaks() ? T("The picture jumps with the loud parts of your sound.") : T("Follows the loudness of your sound once you choose one below.")) : "";
        pulseNote.style.display = pulseNote.textContent ? "" : "none";
        const L = pictureLen(), src = v.kind === "video" ? vTrim.len : v.info.duration || 0;
        speedNote.textContent = [
          Math.abs(L - src) > 0.01 ? T("Picture plays for {0} instead of {1}.", fmtT(L), fmtT(src)) : "",
          S.audioMode === "own" && FX.hasTime(fx) ? T("The video's own sound follows") + (fx.speed === 1 ? "" : S.afx.keepPitch ? T(" (same voice pitch)") : T(": faster sounds higher, slower sounds deeper")) + (fx.dir !== "normal" ? T(", and it plays backwards too.") : ".") : "",
          fx.dir !== "normal" && v.kind === "video" ? T("Reverse and boomerang show in the created sticker (the video preview plays forwards).") : "",
        ].filter(Boolean).join(" ");
        const names = [...PARTS.summary(allParts()), ...FX.summary(fx, v.kind)];
        const ev = v.edge || v.matte;
        const edgeNames = ev ? [v.matte || v.edge.orig ? T("Cut out") : "", ev.outline !== "none" ? T("Outline") : "", ev.shadow ? T("Shadow") : ""].filter(Boolean) : [];
        fxSummary.textContent = names.length || edgeNames.length ? [...edgeNames, ...names].join(" · ")
          : v.kind === "image" ? (cutOk() ? T("No effects yet: try Cut out, Parts, Filters, Animate or Text below.") : T("No effects yet: try Parts, Filters, Animate or Text below."))
            : cutOk() ? T("No effects yet: try Cut out, Filters, Animate or Text below.") : T("No effects yet: try Filters, Animate or Text below.");
        fxReset.style.display = names.length ? "" : "none";
        const p0 = params();
        PV.L = p0.missing ? pictureLen() || 3 : stickerLength(p0);
        if (v.kind === "slides") {
          PV.cuts = p0.missing ? WAAS.slides.cuts(v.slides.length, PV.L) : p0.visual.cuts;
          for (const x of transBtns) x.b.classList.toggle("on", S.slideOpts.trans === x.id);
          for (const x of timingBtns) x.b.classList.toggle("on", S.slideOpts.timing === x.id);
          const each = PV.L / v.slides.length;
          slideNote.textContent = p0.missing
            ? T("The slideshow lasts as long as your sound: choose one below. Preview: {0} per photo.", fmtT(each))
            : p0.silent ? T("No sound: each photo shows for {0} ({1} in all). Set the length under Sound, or choose a sound there to follow it.", fmtT(each), fmtT(PV.L))
            : S.slideOpts.timing === "beat"
              ? (soundPeaks() ? T("Photos change on the strongest beats of your sound (about {0} each).", fmtT(each)) : T("Photos change evenly until the sound's waveform is ready."))
              : T("Each photo shows for {0} ({1} of sound, {2} photos).", fmtT(each), fmtT(PV.L), v.slides.length);
        }
        renderPreview();
      }

      soundSection.style.display = v ? "" : "none";
      const ownOk = !!(v && v.kind === "video" && S.videoAudio);
      ownBtn.disabled = busy || !ownOk;
      fileBtn.disabled = micBtn.disabled = busy && !R.mr;
      if (S.audioMode === "own" && !ownOk && v) S.audioMode = "file";
      ownBtn.classList.toggle("on", S.audioMode === "own");
      fileBtn.classList.toggle("on", S.audioMode === "file");
      micBtn.classList.toggle("on", S.audioMode === "mic");
      webBtn.classList.toggle("on", S.audioMode === "search");
      webBtn.disabled = busy;
      noneBtn.classList.toggle("on", S.audioMode === "none");
      noneBtn.disabled = busy;
      searchBox.style.display = (LAY.adding ? LAY.adding === "search" : S.audioMode === "search") ? "" : "none";
      ownNote.style.display = S.audioMode === "own" ? "" : "none";
      const showTrim = (S.audioMode === "file" || S.audioMode === "mic" || S.audioMode === "search") && S.audioFile && S.audioFileFrom === S.audioMode;
      fileUi.style.display = S.audioMode === "file" || showTrim ? "" : "none";
      const L = pictureLen(), k = soundStretch();
      matchBtn.parentNode.style.display = showTrim && L > 0 ? "" : "none";
      lab(matchBtn, "length", T("Match picture length (") + fmtT(L) + ")");
      matchBtn.disabled = busy;
      const matched = showTrim && L > 0 && Math.abs(aTrim.len * k - L) < 0.02;
      matchInfo.textContent = matched ? T("✓ Same length") : showTrim && aTrim.dur * k < L - 0.02 ? T("Sound is only {0}", fmtT(aTrim.dur * k)) : "";
      matchInfo.className = "grow " + (matched ? "ok" : "muted");
      audPick.style.display = S.audioMode === "file" ? "" : "none";
      audInfo.style.display = showTrim || S.audioMode === "file" ? "" : "none";
      if (!showTrim && aWrap.style.display !== "none") aTrim.stop();
      aWrap.style.display = showTrim ? "" : "none";
      if (showTrim) requestAnimationFrame(aTrim.drawWave);
      recBox.style.display = (LAY.adding ? LAY.adding === "mic" : S.audioMode === "mic") ? "" : "none";
      audPick.disabled = busy;
      fitWrap.style.display = v && !isStill(v.kind) && S.audioMode !== "own" && S.afx.loop === "off" ? "" : "none";
      fitSel.value = S.fit;

      const p = params();
      refreshSoundFx(p, showTrim, busy);
      refreshLayers(p);
      const silentP = !!(p.silent && v);
      silentBox.style.display = silentP ? "" : "none";
      if (silentP) {
        const what = v.kind === "image" && p.still ? T(" It will be a still picture. To make it move, use Parts or Animate above.")
          : !isStill(v.kind) ? T(" The clip plays without sound ({0}).", fmtT(p.audio.dur)) : "";
        silentNote.textContent = (S.audioMode === "none" ? T("No sound: the sticker will be silent.") : T("Sound is optional: without one, the sticker is silent.")) + what;
        silentLenBox.style.display = isStill(v.kind) && !p.still ? "" : "none";
        for (const x of silentLenBtns) {
          x.b.classList.toggle("on", (S.silentLen || 0) === x.v);
          if (!x.v) x.b.textContent = S.silentLen ? T("Auto") : T("Auto ({0} s)", WAAS.i18n.num(+silentLen().toFixed(1)));
        }
      }
      soundSummary.textContent = p.missing || p.silent ? "" : T("Sticker length: {0}", fmtT(stickerLength(p))) + (!isStill(p.visual.kind) && Math.abs(p.visual.disp - p.audio.dur) > 0.05 ? T(" (picture {0}, sound {1})", fmtT(p.visual.disp), fmtT(p.audio.dur)) : "");

      createSection.style.display = v || S.result ? "" : "none";
      missing.textContent = p.missing && v ? p.missing : p.silent && v ? T("No sound: it will be a regular sticker.") : "";
      const stale = !!S.result && S.resultKey !== paramsKey();
      createBtn.disabled = busy || !!p.missing;
      if (createBtn.dataset.t !== (S.result ? (stale ? "again" : "done") : "new")) {
        createBtn.dataset.t = S.result ? (stale ? "again" : "done") : "new";
        lab(createBtn, S.result && !stale ? "check" : null, S.result ? (stale ? T("Create sticker again") : T("Created — create again")) : T("Create sticker"));
      }
      createBtn.classList.toggle("done", !!S.result && !stale);
      cancelBtn.style.display = busy && G.abort && WAAS.activeRun && /^create/.test(WAAS.activeRun) ? "" : "none";
      staleNote.style.display = stale ? "" : "none";
      result.style.opacity = stale ? ".5" : "";

      sendSection.style.display = S.result ? "" : "none";
      const chat = activeChatName();
      chatName.textContent = chat ? "(" + chat.slice(0, 28) + ")" : "";
      sendOpenBtn.disabled = busy || !S.result || !WAAS.waReady || !chat;
      sendFwdBtn.disabled = sendSelfBtn.disabled = busy || !S.result || !WAAS.waReady;
      saveBtn.disabled = busy || !S.result;
      const pk = packsOn();
      packBtn.style.display = pk ? "" : "none";
      packBtn.disabled = busy || !S.result || !!PK.job;
      keepTip.textContent = pk ? T("To keep a sticker for later, add it to a WhatsApp pack: it then shows in WhatsApp's own sticker tray, with its sound.")
        : T("To keep a sticker for later, send it to «You», then long-press it in WhatsApp and add it to favourites.");
      const unlinked = !WAAS.waReady && !!(WAAS.link && WAAS.link.needed);
      linkHelp.style.display = unlinked && !S.result ? "" : "none";
      if (unlinked) waNote.replaceChildren(T("WhatsApp isn't linked yet: link it to send stickers (it takes about a minute)."), " ", waHow);
      else waNote.textContent = WAAS.waReady ? (chat ? "" : T("No chat is open in WhatsApp: close this panel and open one to use «Send to open chat»."))
        : T("WhatsApp is not connected yet. Close this panel and link your phone (Link with phone number), then come back.");
      waNote.style.display = waNote.textContent ? "" : "none";
      sheet.classList.toggle("dark", isDark());
      if (WAAS.theme) {
        const m = WAAS.theme.mode;
        for (const x of themeItems) x.b.classList.toggle("on", x.m === m);
        for (const x of langItems) x.b.classList.toggle("on", x.m === WAAS.i18n.mode);
      }
      fadeTabs();
      updateDock();
      undoButtons();
      noteSoon();
    });

    // ---------------------------------------------------------------- open / close
    let visible = false;
    // The panel slides up when it opens and down when it closes (unless the phone asks for less motion).
    let hideTimer = 0;
    const calm = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
    function show() {
      fit();
      RECENT.done = false;
      clearTimeout(hideTimer);
      sheet.classList.remove("leave");
      sheet.style.transform = sheet.style.transition = "";
      const was = visible && host.style.display !== "none";
      host.style.display = "";
      if (!was && !calm()) { sheet.classList.remove("enter"); void sheet.offsetWidth; sheet.classList.add("enter"); }
      visible = true;
      refresh();
      kick();
      try { bridge() && bridge().panelVisible(true); } catch (e) { /* ignore */ }
      if (WAAS.lockZoom) WAAS.lockZoom(true);
      if (WAAS.link) WAAS.link.refresh();
    }
    function hide() {
      vTrim.stop(); aTrim.stop();
      stopAll();
      try { resAudio.pause(); } catch (e) { /* ignore */ }
      if (AS.close) AS.close();
      visible = false;
      clearTimeout(hideTimer);
      if (calm() || host.style.display === "none") { host.style.display = "none"; sheet.style.transform = sheet.style.transition = ""; }
      else {
        sheet.classList.remove("enter");
        sheet.style.transition = "";
        sheet.style.transform = "";
        sheet.classList.add("leave");
        hideTimer = setTimeout(() => { host.style.display = "none"; sheet.classList.remove("leave"); }, 280);
      }
      try { bridge() && bridge().panelVisible(false); } catch (e) { /* ignore */ }
      if (WAAS.lockZoom) WAAS.lockZoom(false);
      if (WAAS.link) WAAS.link.refresh();
    }
    function toast(txt) {
      try { if (bridge()) bridge().toast(txt); } catch (e) { /* ignore */ }
    }

    async function shareLog() {
      let caps = null;
      try { caps = await WAAS.capabilities(); } catch (e) { caps = { error: e.message }; }
      let diag = null;
      try { diag = WAAS.waReady ? await WAAS.wa.diagnose() : null; } catch (e) { diag = { error: e.message }; }
      const content = JSON.stringify({ exported: new Date().toISOString(), version: WAAS.VERSION, ua: navigator.userAgent, screen: [screen.width, screen.height, innerWidth, innerHeight, devicePixelRatio], waReady: WAAS.waReady, caps, diag, entries: WAAS.getFullLog() }, null, 1);
      const name = "audio-stickers-log-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + ".json";
      const A = bridge();
      if (A && A.shareText) A.shareText(name, content);
      else download(new Blob([content], { type: "application/json" }), name);
    }

    // Files shared to the app from the gallery (Android share sheet).
    async function pullShared() {
      const A = bridge();
      if (!A || !A.takeShared) return;
      let items = [];
      try { items = JSON.parse(A.takeShared() || "[]"); } catch (e) { items = []; }
      if (!items.length) return;
      show();
      closeLibrary();
      closeSettings();
      const pics = [];
      for (const it of items) {
        try {
          const r = await fetch(it.url);
          if (!r.ok) throw new Error("HTTP " + r.status);
          const blob = await r.blob();
          const file = new File([blob], it.name || "shared", { type: it.type || blob.type });
          log("info", "ui:shared", { type: file.type, bytes: file.size });
          if (isAudioFile(file) && !isVideoFile(file)) { S.audioMode = "file"; await setAudioFile(file, "file"); }
          else pics.push(file);
        } catch (e) {
          log("error", "ui:shared-error", e);
          picInfo.textContent = T("Could not open the shared file: ") + e.message;
        }
      }
      if (pics.length) await pickFiles(pics);
      refresh();
    }

    refreshers.add(syncSegs); // last: after every other refresher has set «on»
    WAAS.onReady && WAAS.onReady(refresh);
    setInterval(() => { if (visible && !G.busy) refresh(); }, 2000);

    WAAS.ui = {
      show, hide, shareLog, pullShared,
      toggle: () => (visible ? hide() : show()),
      // Android back: closes an action sheet, Settings, then the sticker, then My stickers, then the panel.
      back: () => {
        if (!visible) return false;
        if (AS.close) AS.close();
        else if (SET.open) closeSettings();
        else if (CE.on && !LIB.open) ceDone();
        else if (PT.mode && editingParts() && !LIB.open) { if (PT.mode === "shape") endShape(); PT.mode = null; refresh(); drawParts(); renderPreview(); }
        else if (LIB.open) libBack();
        else hide();
        return true;
      },
      get visible() { return visible; },
      _state: S,
      _root: root,
      _picEl: () => picEl(),
      _vTrim: vTrim,
      _snapshot: () => snapshot(),
      _history: H,
      _lib: LIB,
      _openLibrary: (tab) => openLibrary(tab),
      _yt: { YT, audio: ytAudio, start: () => ytStart(), seek: (t) => ytSetPos(t) },
      _packs: { PK, sync: (id, o) => syncPack(id, o), open: (id) => openPack(id), pick: (id) => pickForPack(id), list: () => renderPacks() },
      _aTrim: aTrim,
      _setFx: (patch) => setFx(patch),
      _setAfx: (patch) => setAfx(patch),
      _pv: PV,
      _lay: LAY,
      _snd: SND,
      _audio: AU,
      _parts: { PT, plan: () => curPlan(), fills: () => [...FILLS.map.values()].map((e) => ({ key: e.key, good: !!e.good, failed: e.failed, running: !!FILLS.job && FILLS.job.e === e, stats: e.good && e.good.stats })), input: (L) => partsInput(L), set: (patch) => setPart(patch), addAt: (x, y) => addPartAt({ x, y }), draw: () => drawParts(), geo: (i) => partGeo(S.parts[i], cropBox.clientWidth),
        CE, smart: () => smart(), SM, shapeStep: (d) => shapeStep(d) },
    };
    refresh();
    // After a reload with the panel open (a new language), the app still thinks it is: its button would stay hidden.
    try { if (!visible && bridge()) bridge().panelVisible(false); } catch (e) { /* ignore */ }
    log("info", "ui:mounted", { scale: host.style.zoom });
    setTimeout(pullShared, 500);
  }

  WAAS.mountUI = mount;
})();
