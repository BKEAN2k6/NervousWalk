# Module `firmware/` — ESP32 + MPU6050 IMU Streaming

**Owner**: Embedded/IoT Role  
**Status**: Scaffold / awaiting hardware wiring & calibration constants.

## Units (Strict)
- `timestamp_ms`: `ms`
- `accel_mps2`: `m/s^2` (`x`, `y`, `z`)
- `gyro_radps`: `rad/s` (`x`, `y`, `z`)
- `pitch_rad`, `roll_rad`: `rad` (degrees only at UI display layer)

Output conforms to `../shared/schemas/iot_imu.schema.json`.

## Run unit tests
```bash
python3 -m unittest discover -s tests
```
