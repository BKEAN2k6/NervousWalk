# Module `fusion/` — Conditional Ground-Plane Geometric Correction & Evaluation

**Owner**: Sensor Fusion / Research Validation Role

## Core Scientific Comparison (V1)
- **Baseline A**: Camera only, assuming fixed nominal mounting pitch angle (`theta_0_rad`).
- **Method B**: Camera + IMU pitch compensation (`theta_0_rad + pitch_delta_rad`).
- **Metrics**: `MAE` and `RMSE` in meters (`m`) across tilt angles (`-20°`, `-10°`, `0°`, `+10°`, `+20°`) and distances (`0.5 m`, `1.0 m`, `1.5 m`).

## Run unit tests
```bash
python3 -m unittest discover -s tests
```
