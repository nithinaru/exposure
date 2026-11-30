# etch

Laser light, scanned through smoke and burned onto film by whatever you play. A fan tribute to the LASERIUM photograph (Elsa Garmire, Ivan Dryer & Dale Pelton, 1973) behind Ye's OUT OF MY MIND cover. Live at etch.chat (Vercel project `etch`, deploys on push to main).

## Layout
- `index.html` — page, styles, credit (`window.CREDIT`), fonts (IM Fell DW Pica)
- `main.js` — renderer, the OG scanner light, audio analysis, film stocks, dials, film strip, interfaces (sleeve, program)
- `versions/*.js` — the other lights (waveform, photons, beams, liquid, tunnel); OG is `liquid.js` with `{ og: true }`
- `audio/` — the two songs; `media/` — README gifs (not deployed)

## Rules
- Credit Laserium visibly everywhere it already appears. Never use the album art itself.
- Test with `?mute` so audio stays silent while the analysis runs.
- Git: short lowercase commit titles, no co-author lines or session links.
