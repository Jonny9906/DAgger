# DAgger on SuperTuxKart

A kart learns to steer from camera images by imitating an expert. This project implements **DAgger** (Dataset Aggregation) from [Ross, Gordon and Bagnell (2011)](https://proceedings.mlr.press/v15/ross11a/ross11a.pdf) and compares it with behavioral cloning in the [SuperTuxKart](https://supertuxkart.net) racing game.

![The trained learner steering the kart around a bend on the Lighthouse track](media/learner.gif)

*The trained learner on the Lighthouse track. It steers using only the camera image, at full throttle.*

Behavioral cloning only sees the expert's perfect laps, so a small steering mistake puts the kart in a place it never trained on, and the mistakes compound. DAgger lets the learner drive, asks the expert what it should have done in each frame, and retrains on everything collected so far.

## Architecture from the paper

**The policy.** Each game image becomes a small vector of color values, and a linear model turns it into a steering command.

```mermaid
flowchart LR
    frame["Game image<br/>800 × 600"] --> small["Resize to 25 × 19<br/>LAB color"]
    small --> x["Feature vector x<br/>1,425 values"]
    x --> linear["Linear controller<br/>ŷ = wᵀx + b"]
    linear --> steer["Steering<br/>-1 to 1"]
```

**The training loop.** The expert drives the first lap. After that the learner drives, and the expert only provides labels.

```mermaid
flowchart LR
    drive["<b>Drive one lap</b><br/>Iteration 1: expert<br/>After that: learner"] --> label["<b>Label</b><br/>Expert gives the correct<br/>steering for every image"]
    label --> data[("<b>Aggregate</b><br/>D ← D ∪ Dᵢ")]
    data --> train["<b>Retrain on all of D</b><br/>Ridge regression<br/>λ = 0.001"]
    train -->|"repeat for 20 iterations"| drive
    train --> best["<b>Return</b><br/>Best policy on validation"]
```

The model minimizes `mean((wᵀx + b − y)²) + λ/2 · ‖w‖²`, which has an exact solution. If the kart leaves the track, it is put back at the center and the lap continues.

### What this project does differently

| | Paper | This project |
| --- | --- | --- |
| Expert | Human with a joystick | Steering rule that reads the simulator's state |
| Track | Star Track | Lighthouse |
| Steering updates | 5 per second | 10 per second |
| Put back on the track | When the kart falls off | After 1 second off the road |
| Score | Falls per lap | Laps finished and departures from the road per lap |

## Run it on a Mac

You need Python 3.12. From this folder:

```sh
python3.12 -m venv .venv
.venv/bin/pip install -r supertuxkart/requirements-stk.txt
```

The first run downloads the game assets (about 700 MB).

**Watch the trained learner drive a lap**, no training needed:

```sh
.venv/bin/python lane_following/dagger.py --watch
```

**Train it yourself.** For a quick check that takes about two minutes, use fewer rounds:

```sh
.venv/bin/python lane_following/dagger.py --rounds 4 --eval-episodes 4 --test-episodes 4
```

For the full 20 rounds, saving the result:

```sh
.venv/bin/python lane_following/dagger.py --save my_learner.npy
.venv/bin/python lane_following/dagger.py --watch my_learner.npy
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--rounds` | 20 | DAgger rounds, and expert laps for behavioral cloning |
| `--eval-episodes` | 10 | Solo laps used to score each round |
| `--test-episodes` | 20 | Solo laps in the final test |
| `--workers` | 4 | Simulators to test with in parallel |
| `--rescue-after` | 10 | Ticks off-road before the kart is put back, or 0 to never do it |
| `--save FILE` | off | Save the trained DAgger weights |
| `--watch [FILE]` | off | Skip training and watch saved weights drive one lap |
| `--render` | off | Show the race window while training, one lap at a time |
| `--lane` | off | Use the small lane simulator, which finishes in under a second |

Run the tests with `.venv/bin/python -m unittest supertuxkart.test_preprocessing`.

## Files

| File | Contents |
| --- | --- |
| `lane_following/dagger.py` | The learner, DAgger, behavioral cloning and evaluation |
| `lane_following/lane_sim.py` | A small lane-following simulator in plain Python |
| `supertuxkart/stk_sim.py` | The kart simulator wrapper, steering expert and reset |
| `supertuxkart/preprocessing.py` | Camera image to feature vector |
| `weights/dagger.npy` | Weights of a learner trained for 20 rounds |

## Watch the built-in bot

Double-click `supertuxkart/Start SuperTuxKart.command`, or pick a track from the terminal:

```sh
.venv/bin/python supertuxkart/stk_sim.py --track snowtuxpeak
```

This is the game's own AI, not the learner. Use `dagger.py --watch` to watch the learner.

## Control the kart from Python

```python
from contextlib import closing
from supertuxkart.stk_sim import KartSteeringEnv

with closing(KartSteeringEnv(rescue_after=10)) as env:
    obs, done = env.reset(seed=7), False
    while not done:
        image = env.get_image()                         # 600 x 800 x 3 camera frame
        obs, done = env.step(env.expert_action(obs))    # Steering from -1 to 1
    print(env.distance, env.finished, env.departures)
```

One step is 0.1 seconds at full throttle. A race ends after one lap or 1,500 steps.
