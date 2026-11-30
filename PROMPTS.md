# Prompts for Claude Code (run in order)

Start every session with: "Read CLAUDE.md, FEATURES.md and index.html first."

---

## 0. Repo setup
Set this folder up as a git repo for a static Vercel site. Add a .gitignore that ignores audio/ and screenshots of copyrighted art. Make a `vercel.json` only if needed. Keep index.html working at every step. Follow the git rules in CLAUDE.md.

## 1. Rendering rewrite (most important)
v1 looks like a vector drawing, not a photograph of light, and long exposure clips to white. Rewrite the renderer in WebGL2 following "Look direction" in CLAUDE.md:
- HDR half-float accumulation buffer, additive blending, per-frame decay (live ~0.85, exposure ~0.998)
- ACES/filmic tone mapping to screen, with an exposure control
- wavelength→RGB colors (CIE fit) instead of HSL
- soft gaussian ribbon strokes (instanced), brightness falloff across width
- multi-pass bloom, light chromatic aberration, film grain, vignette
Keep all existing audio logic, controls and keyboard shortcuts. Cap DPR at 2 and drop the band count on phones. Run it locally, take screenshots of live and exposure mode with the demo synth, and keep iterating on the look until it reads as a real long-exposure photo of moving light. Show me the screenshots.

## 2. Camera controls + develop
Add camera-style controls (shutter, ISO, aperture) per FEATURES.md, styled as minimal dials that match the current monospace UI. Make develop export at 2x with 1:1, 4:5 and 9:16 crop options and the caption strip.

## 3. Record clip
Add a "record" button: MediaRecorder on the canvas stream + the audio output, 15s or full track, export webm (and mp4 where the browser supports it). This is what I'll post on X.

## 4. Mix crossfader
Play original and Mike Dean mix in sync (two media elements or decoded buffers, one clock). Replace the track buttons for these two with a crossfader; the analyser reads the mixed output. Handle the case where only one file exists.

## 5. Phone as light wand
Desktop shows a small QR code; phone opens /wand, gets gyro permission, and streams orientation to the desktop over a realtime channel (pick the simplest: PartyKit or Ably free tier). The wand steers the cone and can "paint" a light trail into the exposure. Tell me exactly what accounts/keys I need to set up.

## 6. Polish + ship
Intro screen copy, Open Graph image (use a developed exposure we generate, never the album art), favicon, mobile layout pass, performance check on an iPhone-sized viewport. Then help me deploy with `vercel`.

## Later (pick from FEATURES.md)
Darkroom wall, webcam light painting, listening together, light-cone physics mode.
