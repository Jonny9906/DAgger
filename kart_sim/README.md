# Kart Lab

Watch a policy drive the existing `lane_sim.LaneEnv` on a 3D alpine course. The Python environment owns every observation, steering update and termination decision. The browser interpolates between ticks so the animation stays smooth.

## Start a session

On macOS, double-click **Start Kart Lab.command** in this folder. From a terminal in `DAgger/Implementation`, run

```sh
python3 -m kart_sim --seed 7
```

A browser opens on this computer. Press **Space** to start the expert. The same seed recreates the road, starting position and starting speed. Set the driver to **Coast** to see zero steering or **Manual** to steer with **A** and **D**. On seed 7 the expert completes all 200 ticks and Coast leaves the road at tick 11.

Use Python 3.8+ and a recent browser. All rendering code, fonts and artwork are local. A browser without WebGL 2 uses an overhead canvas. No package installation or build step is required.

The server listens on `127.0.0.1`. Use the printed address if the browser does not open. Run with `--no-open` to skip browser launch, or `--port 8765` for a fixed port. One server runs one active episode at a time. Opening a new tab resets it. Press **Ctrl+C** in the terminal to stop it.

## Watch live inference

If your inference code already has a callable that accepts one observation and returns one steering value, pass it directly from Python.

```python
from kart_sim import run
from lane_sim import expert_action

# Runnable example. Replace expert_action with your own inference callable.
run(expert_action, seed=7)
```

For an importable function, use the command line. This example exercises the **Model** input with the existing expert.

```sh
python3 -m kart_sim --policy lane_sim:expert_action --seed 7
```

Replace `lane_sim:expert_action` with your own `module:function`. Importing that module should only load what inference needs. The simulator includes no training or learned weights.

- The argument is an immutable `Observation`. Use `tuple(obs)` for the ordered features `(offset, lateral_speed, road_ahead)`.
- Return one finite scalar in `[-1, 1]`. A negative value accelerates left. Zero preserves lateral speed. An invalid value pauses the run with the failing tick.
- **Model** is selected automatically when a callback is supplied. It runs once per new step in a local server thread. Playback waits for slow predictions. Resetting creates a fresh `LaneEnv` and reuses the same callable.
- A run ends when `abs(offset) > 2.4` or the kart reaches 200 ticks. The simulation checks the center of the kart. Scenery and wheel positions are cosmetic.

## Inspect a run

| Control | Effect |
| --- | --- |
| Space | Play, pause or replay a completed run |
| ← / → | Inspect the previous tick or advance one tick |
| A / D | Accelerate left or right in Manual mode |
| R | Reset the selected driver and seed for a fresh run |
| C | Cycle through chase, wide and overhead cameras |
| T / F / ? | Toggle telemetry, toggle full screen or open help |
| Timeline | Seek through the recorded portion of the run |
| Speed menu | Change playback from 0.25× to 4×. Normal speed targets 10 ticks per second. |

At tick `t`, telemetry shows the current observation. **Steering** is the action that moved the kart from `t-1` to `t`. **Expert** is the expert's action for that same pre-step observation. Both are empty at tick zero. The history graph on larger screens plots the driver in lime and the expert in white. Click the graph to inspect a decision. Steering MAE is the mean absolute difference between those two actions over the run.

Rewinding and replaying reuse recorded states. New predictions resume at the end of the recording. Press **R** to rerun inference from the beginning.

## Save and load

The download button saves the recorded run as JSON, including the seed, applied actions and per-tick states. Use the upload button to play it back without a model. The simulator reconstructs states from the seed and actions using `LaneEnv`. You can also open a short action log such as

```json
{"seed": "7", "actions": [-0.1, -0.2, 0.0, 0.2]}
```

Use a string for large integer seeds. Recording ends at the first off-road step, the course finish or the end of the action list.

## Verification

Run `python3 -m unittest -v kart_sim.test_simulator` from `Implementation`. Tests compare seeded runs with the underlying environment and cover callback timing, invalid actions, stale requests and partial replays.

Three.js 0.160.1, its RoundedBoxGeometry helper, Inter and Barlow are bundled under `static/vendor` with their license texts.
