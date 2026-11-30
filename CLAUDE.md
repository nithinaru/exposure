# EXPOSURE

Interactive light-and-sound visualizer for Ye's single "OUT OF MY MIND" (surprise drop, Nov 27 2026). Static site, deployed on Vercel, made to be shared as a tweet.

## Context
- The cover art is a long-exposure photo of a light installation. Someone already shipped a visualizer inspired by it (light-cone-three.vercel.app: hover/touch, hue picker, speed slider). Ours has to be clearly different, not a copy of theirs.
- Mike Dean just put out a new mix of the song with heavier synths. We want 2-3 versions on the site and let people switch between them.
- Owner: Nithin Aruswamy (@ X). He'll post a screen recording + a developed exposure as the tweet.

## The idea (what makes it ours)
1. **The song draws the spectrum.** Visible light runs from red (low frequency) to blue (high frequency), and so does sound. Each ring of the cone is one audio frequency band: bass lights the red rings at the apex, treble lights the blue rings at the mouth. When the Mike Dean synths come in, the blue end fills in.
2. **Beats are wavefronts.** Kick detection sends a bright ring down the cone at a constant speed, like light.
3. **Long exposure + Develop.** Leave the shutter open for the whole song so the listen builds up into one image, then "develop" it into a PNG print with a caption. Every listen comes out different, so people post their own prints back. This is the share loop.
4. **Mix A/B at the same timestamp.** Switching between original and Mike Dean mix keeps the position, so you can watch the light change.

## Current state (v1, index.html)
- Single file, Canvas 2D with `lighter` compositing, Web Audio AnalyserNode (fftSize 4096), 60 log-spaced bands from 28 Hz to 15 kHz.
- Tracks list at top of the script (`TRACKS`): original, mike dean mix (expects `audio/original.mp3`, `audio/mike-dean.mp3`), demo synth (built-in, so the page works with no files), mic. Drag-and-drop any audio file adds a track.
- Modes: live (fast fade) and long exposure (very slow fade). `develop` saves a PNG.
- Drag to tilt the cone, phone tilt on mobile, keys: space, e, d, h, 1-9.
- screenshots/live.png and screenshots/exposure.png show v1 on the demo synth.

## Known problems with v1 (fix these first)
- It looks like a vector drawing, not a photograph of light. Too thin, too even, HSL colors look flat and synthetic.
- Long exposure clips to white quickly because Canvas 2D is 8-bit and `lighter` saturates.
- See PROMPTS.md step 1 for the rendering rewrite.

## Look direction
Make it look like a real long-exposure photograph of moving light: a photo, not a vector drawing. Direction changed (Nov 30): the 3D form should match the cover's light work as closely as possible from the default "cover view" angle and still hold up when rotated. Generated in code, never the image file itself. The original artist must be credited visibly (window.CREDIT in index.html; shown on the intro, as a persistent chip, and on developed prints). Still don't copy the other visualizer.

## Audio reactivity
Whole-song features (bass, mid, high, loudness, kick/snare onsets, spectral centroid), each auto-levelled, drive the whole sculpture together. No per-ring band mapping. Three switchable styles that crossfade: body (cone breathes, broad overlapping low/mid/high zones), waves (kicks run apex→mouth, snares run back), trace (each loop drawn live by a moving head, speed = loudness). Hover makes light lean away from the cursor and flare.
- WebGL2 (raw or three.js / regl). Render every frame into a half-float (RGBA16F) HDR accumulation buffer with additive blending, then tone map (ACES or filmic) to the screen. This is what stops it clipping and makes overlaps bloom instead of going flat white.
- Colors from a wavelength-to-RGB conversion (e.g. a CIE 1931 fit, ~620 nm at the bass end to ~450 nm at the treble end), not HSL hue. Real spectral colors are more saturated and the yellow/green band is narrow.
- Strokes as soft gaussian ribbons (instanced quads or thick line shader), with brightness falling off across the width, not 1px canvas lines.
- Multi-pass bloom (downsample/upsample chain), light chromatic aberration at the edges, subtle film grain and vignette. Deep true black background.
- Motion blur comes for free from the accumulation buffer: live mode = decay ~0.85/frame, exposure mode = decay ~0.998/frame.
- Exposure / ISO, shutter speed and bloom should be tweakable at runtime.

## Constraints
- Static site, no build step required (a small Vite build is fine if it really helps). Must work on mobile Safari and Chrome, 60fps on a MacBook, degrade gracefully on phones (cap DPR, fewer bands).
- No copyrighted assets in the repo. Audio files are gitignored. Don't put lyrics on the site. Don't use the album art itself anywhere.
- Audio hosting: hosting full Ye tracks publicly is the likeliest takedown risk. Keep mic + drag-and-drop as first-class inputs so the site works with zero hosted audio.

## Git rules (Nithin's, always follow)
- Never add Claude as a contributor or co-author. No `Co-Authored-By` trailers, no session links, no "Generated with Claude Code" lines in commits or PR descriptions. Ever.
- Commit titles sound human: direct, concise, simple (e.g. "move renderer to webgl", "add mix crossfade").
- Code comments: very concise, casual, contractions.
