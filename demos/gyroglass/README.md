# Aurora Orrery

Aurora Orrery is the standalone, silent presentation of the Gyroglass armillary model. Three counter-rotating elliptical bands, a faceted suspended lens, calibration marks and four orbital crystals are animated as one instrument. The wire material is shaded on the GPU with moving cyan, violet and amber spectral bands.

The launcher pairs the model with the engine's nebula art pass, full-resolution HDR, parallax, bloom and glass finish:

```sh
make run-aurora-orrery
```

Build only the executable with:

```sh
cmake --build build --target aurora_orrery
```

The standalone demo has no soundtrack. A BPM clock keeps the visual pulse alive. Use Left/Right to orbit the camera, R to recenter, Q or Esc to quit, and H to view the engine controls.
