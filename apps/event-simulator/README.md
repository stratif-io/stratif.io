# Event Simulator Studio

An editor for the scenarios of `uv run seed`: load one, change it, see its
effect on the main metrics, and copy the YAML it shows into
`services/event_simulator/presets/<name>.yaml`. It never writes to the disk.

```bash
bun run dev:simulator  # http://localhost:5180
```

It is a tool for contributors, and is not part of the releases.

The preview comes from `services/event_simulator/simulator/preview.py`, which
estimates the curves with formulas so that they follow the sliders. `uv run seed`
draws every user one by one, so its numbers are different.
