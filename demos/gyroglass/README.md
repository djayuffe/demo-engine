# Aurora Orrery

Aurora Orrery is the standalone presentation of the Gyroglass armillary model. Three counter-rotating elliptical bands, a faceted suspended lens, calibration marks and four orbital crystals are animated as one instrument at 60 Hz. The wire material is shaded on the GPU with moving cyan, violet and amber spectral bands, and the GPU ribbon deformation responds to beat attacks. Audio bass, mid and treble bands drive the core, glints and spectral motion.

The launcher pairs the model with the engine's nebula art pass, full-resolution HDR, parallax, bloom and glass finish:

```sh
make run-aurora-orrery
```

Start a specific GPU material mode directly:

```sh
./build/aurora_orrery --mode prism
./build/aurora_orrery --mode photon
```

Build only the executable with:

```sh
cmake --build build --target aurora_orrery
```

The Orrery now has three GPU material modes: **Aurora Glass** (spectral aurora), **Spectral Prism** (dichroic interference, caustics and subtle RGB dispersion), and **Photon Lens** (a beat-reactive accretion ring, polar jets and localized screen-space gravitational lensing with an HDR scattering halo). Its model includes a three-axis optical gimbal, nested focal crystals, calibrated orbital graduations, trussed band supports and four orbiting crystal satellites. M cycles the modes without rebuilding geometry. Up/Down changes orbital speed from 25% to 180%; Left/Right orbits the camera and R recenters it.

The default CC0 soundtrack is *Wireframe Pulse* (128 BPM). Eight bundled tracks are available; S skips tracks and `--music-preset stars|rendezvous|silicon|pulse|edm|dnb|jazz|ambient` selects a style. The hybrid beat detector follows real attacks and falls back to the BPM clock when playback is unavailable. Q or Esc quits, and H shows the engine controls. `--silent` keeps the visual beat clock and disables audio.
