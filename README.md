<p align="center">
  <img src="media/mark.svg" width="72" alt="">
</p>

<h1 align="center">etch</h1>

<p align="center">
  Laser light, scanned through smoke and burned onto film by whatever you play.<br>
  <a href="https://etch.chat"><b>etch.chat</b></a>
</p>

<p align="center">
  <img src="media/hero.gif" width="640" alt="the OG light moving to Out of My Mind">
</p>

<p align="center"><img src="media/spectrum.svg" width="100%" alt=""></p>

### The light

Six ways to draw it. **OG** is the cover: laser beams sweeping through smoke, recorded as a 3D long exposure you can turn around without it resetting.

<p align="center">
  <img src="media/lights.gif" width="640" alt="cycling through OG, waveform, photons, beams, liquid and tunnel">
</p>

| | |
|---|---|
| **OG** | beams spinning and sweeping, smoke gathering on the inner rings |
| **waveform** | the audio signal drives the beam, so every ring is the shape of the sound |
| **photons** | light as particles pouring out of the red spark |
| **beams** | a laser fan through fog, one frequency band per ray |
| **liquid** | a 1960s liquid light show, the light feeding back into itself |
| **tunnel** | inside the cone, flying down it |

### How it moves

The whole piece sways like a body to the song's energy instead of bouncing on every hit.

| sound | light |
|---|---|
| 🥁 kick | a fresh pass of light leaves the red spark and rolls out |
| 🔊 bass | the bell and orange body fill out |
| 🎹 synths | silky, iridescent waves roll around the rings |
| ✨ hats | the blue loops lift |
| 📈 loudness | brightness, and how far the body leans |

### Film stocks

<p align="center">
  <img src="media/stocks.gif" width="640" alt="switching film stocks">
</p>

<p align="center">
  <code>laserium</code> · <code>graduation</code> · <code>808s</code> · <code>yeezus</code> · <code>tlop</code> · <code>ye</code> · <code>ksg</code> · <code>donda</code> · <code>vultures 1</code> · <code>yours</code>
</p>

### Two ways to use it

<p align="center">
  <img src="media/sleeve.png" width="49%" alt="sleeve interface">
  <img src="media/program.png" width="49%" alt="program interface">
</p>

**sleeve** lays it out like a record, with a strip of 35 mm film along the bottom that develops a frame every few seconds. Click a frame to jump back. **program** folds everything into a printed 1973 show program.

Play your own song, use the mic, or try the demo. Hit **develop** to save a print.

<details>
<summary><b>Controls</b></summary>

| | |
|---|---|
| drag | turn the light |
| move the cursor | push through the smoke |
| click / double-click | next stock / back to the cover angle |
| `space` | play / pause |
| `[` `]` | switch light |
| `e` | long exposure |
| `d` | develop a print |
| `f` / `h` | full screen / hide the interface |
| shutter · smoke · react | drag the number sideways |

</details>

<p align="center"><img src="media/spectrum.svg" width="100%" alt=""></p>

### Run it

No build step. From the repo:

```bash
python3 -m http.server 5317
```

Then open http://localhost:5317. Add `?mute` to keep it silent while you work.

### Credit

The *Out of My Mind* cover was made after a photograph of **LASERIUM**, the laser light show started in 1973 by [Elsa Garmire](https://home.dartmouth.edu/news/2016/04/elsa-garmire-recalls-origins-laser-light-shows-science-friday), Ivan Dryer and Dale Pelton. The light is theirs. etch is a fan tribute, not affiliated with Ye or Laserium.
