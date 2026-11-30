# Feature ideas

Ranked roughly by "impact on the tweet" vs effort. ★ = do before posting.

## Camera / darkroom (fits the long-exposure idea)
- ★ **Camera controls**: shutter speed (how long light stays), ISO (gain + grain), aperture (bloom size). Styled like a camera dial, not sliders.
- ★ **Develop → print**: PNG at 2x/4K with a caption strip (track, exposure length, date). Optional 4:5 and 9:16 crops for X/IG/TikTok.
- ★ **Record clip**: MediaRecorder on the canvas + audio → webm/mp4, 15s / full song. One-tap "make my tweet video".
- **Darkroom wall**: public gallery of developed prints (Vercel Blob + KV). Upload is opt-in after develop. Sort by newest / most liked.
- **Shareable seed**: URL encodes track, settings, camera angle, so a print can be re-made by anyone.

## Interaction
- ★ **Phone as light wand**: desktop shows a QR code; scan it and your phone's gyroscope steers the cone / paints light on the big screen in real time (PartyKit / Liveblocks / Ably websocket).
- **Webcam light painting**: hold your phone flashlight up to the webcam; track the brightest pixel and use it as the light source. No server needed.
- **Pinch / scroll to zoom** through the cone (fly down the axis from the apex to the mouth).
- **Tap to emit**: tap anywhere and a wavefront fires from that point, in sync with the next beat.
- **Haptics**: `navigator.vibrate` on kicks for mobile.

## Music
- ★ **Mix crossfader**: one slider between original and Mike Dean mix, both playing in sync; the visual blends with it.
- **Stem solo** (if stems are available): mute everything but synths and watch only the blue end light up.
- **Frequency inspector**: hover a ring to see its Hz range and level.
- **Bring your own song**: drag-and-drop or mic already works; add a "compare" view of two songs' exposures side by side.

## Shared / live
- **Listening together**: everyone on the site at the same time adds their light to one shared exposure; show "N people exposing right now".
- **Daily print**: the shared exposure resets each day and the final frame is saved as "today's print".

## Physics easter egg (Nithin's thing)
- **Light-cone mode**: real Minkowski diagram, time on the vertical axis, the song's playhead as "now", your cursor as an event with its own future/past cone. Short explainer overlay about why the spectrum mapping works.
