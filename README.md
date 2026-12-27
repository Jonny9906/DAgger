# SuperTuxKart simulator

On this Mac, double-click **Start SuperTuxKart.command** to watch the built-in bot drive one lap of Lighthouse. The demo runs independently of the unfinished `dagger.py`.

From the Implementation directory, try another track or run without graphics.

```sh
.venv/bin/python stk_sim.py --track snowtuxpeak --seed 7
.venv/bin/python stk_sim.py --headless
```

To recreate the environment elsewhere, use Python 3.12 and install `requirements-stk.txt` in a virtual environment. The first race downloads the game assets.

## Control the kart from Python

```python
from contextlib import closing
from stk_sim import KartEnv

with closing(KartEnv(render=True)) as env:
    obs = env.reset(seed=7)
    obs, done = env.step(0.0)  # One tick at full throttle, steering straight
```

Steering ranges from -1 to 1. The simulator returns the native observation dictionary, including `center_path_distance`, `velocity`, and `paths_end`. These fields differ from the lane simulator's observation. The bot only supplies actions while it controls the kart. It cannot label externally steered states through this wrapper.

A race ends after one lap or 1,500 ticks by default. Check `env.finished` for lap completion and `env.distance` for progress in meters. A fixed track keeps its layout across seeds. Change tracks to test new layouts.

# Lane-following simulator

The car moves forward one unit per tick on a winding road. You control its lateral acceleration with a continuous steering action from `-1` (full left) to `1` (full right). At `0`, the car keeps its current lateral speed. An episode ends when the car crosses a road edge or completes 200 ticks.

This is a small practice environment inspired by the paper's Super Tux Kart experiment. It uses three numerical observations and an automated steering expert. The original experiment used game images and a human driver. [Ross et al., section 5.1](https://proceedings.mlr.press/v15/ross11a/ross11a.pdf)

## Drive with the expert

Run this from the `Implementation` directory with Python 3.8 or newer. It uses only the standard library.

```sh
python3 lane_sim.py --seed 7 --render
```

Each printed row shows one tick. The `@` marks the car, `.` marks the road center, and `|` marks each edge. Omit `--render` for just the result. Reuse a seed to compare policies on the same course and starting position.

## Query a label from your own rollout

```python
from lane_sim import LaneEnv, expert_action

env = LaneEnv()
obs = env.reset(seed=7)
next_obs, done = env.step(0.0)        # Substitute your policy's action here.
label = expert_action(obs)            # Steering target for the saved, pre-step input.
if not done:
    next_label = expert_action(next_obs)
```

An observation is an immutable tuple of three floats. You can pass `tuple(obs)` to your learner and keep `obs` to query the expert later, even after a reset.

| Field | Meaning |
| --- | --- |
| `offset` | Car position relative to the current road center. Positive means right of center. The edges are at ±2.4. |
| `lateral_speed` | Current sideways speed in world coordinates, in units per tick. Positive means moving right. |
| `road_ahead` | Sideways shift of the road center from here to six ticks ahead. |

`expert_action(obs)` returns a single float in `[-1, 1]`. It aims for the upcoming road center and accounts for the car's existing sideways speed. Only `env.step(action)` advances a running episode. At the end, `env.steps` gives distance traveled and `env.off_road` tells you whether the car crossed an edge.
