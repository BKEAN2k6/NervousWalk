# Module `ai/` — RGB Terrain Detection (Laptop Inference)

**Owner**: AI/CV Role  
**Status**: Scaffold / awaiting trained model weights & real RGB dataset.

## Scope (V1)
4 terrain classes only:
- `normal`
- `uneven_surface`
- `pothole`
- `step`

Output conforms to `../shared/schemas/ai_detection.schema.json`.
Privacy rule: Do NOT commit identifiable videos (faces / license plates).

## Run unit tests
```bash
python3 -m unittest discover -s tests
```
