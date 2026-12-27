"""A fixed-speed lane-following simulator and a queryable steering expert."""

from __future__ import annotations

import argparse
import math
import random
from typing import NamedTuple


TRACK_LENGTH = 200          # One unit of forward travel per tick
LANE_HALF_WIDTH = 2.4
MAX_ACCELERATION = 0.18     # Lateral units per tick squared at full steering
LOOKAHEAD = 6               # Ticks to the previewed point on the road


class Observation(NamedTuple):
    """An immutable snapshot of the car. Positive values point right."""

    offset: float           # Car position minus road center at the current tick
    lateral_speed: float    # Lateral displacement per tick in world coordinates
    road_ahead: float       # Road center six ticks ahead minus current road center
    bias: float             # Always 1


def expert_action(obs: Observation) -> float:
    """Return the expert's steering label for the supplied Observation.

    Pass a current or saved observation, including one reached by your own
    policy. The result is a float from -1.0 (full left) to 1.0 (full right).
    Querying the expert leaves the car at its current position.
    """
    # With a constant acceleration a for h ticks, displacement is
    # h * speed + a * h * (h + 1) / 2, since step() updates speed first.
    target_displacement = obs.road_ahead - obs.offset
    drift = LOOKAHEAD * obs.lateral_speed
    acceleration = 2 * (target_displacement - drift) / (LOOKAHEAD * (LOOKAHEAD + 1))
    return max(-1.0, min(1.0, acceleration / MAX_ACCELERATION))


class LaneEnv:
    expert_action = staticmethod(expert_action)
    n_features = 4

    def features(self, obs: Observation) -> tuple:
        """Return the learner's input, which here is the observation itself."""
        return tuple(obs)

    @property
    def distance(self):
        return self.steps

    @property
    def finished(self):
        return self.done and not self.off_road

    @property
    def departures(self):
        return int(self.off_road)

    def __init__(self):
        """Initialize the environment in place and return None.

        Call LaneEnv() with no arguments to get the environment instance.
        Call reset() on that instance to start its first episode.
        """
        self.steps = 0
        self.off_road = False
        self.done = True
        self._phase = None

    def reset(self, seed: int | None = None) -> Observation:
        """Start a new episode and return its Observation at tick zero.

        Pass an integer seed to reproduce the road, starting position, and
        starting speed. Omit the seed to sample a fresh starting state.
        """
        rng = random.Random(seed)
        self._phase = (rng.uniform(0, math.tau), rng.uniform(0, math.tau))
        self.steps = 0
        self.off_road = False
        self.done = False
        self._position = self._center(0) + rng.uniform(-0.8, 0.8)
        road_speed = self._center(1) - self._center(0)
        self._speed = road_speed + rng.uniform(-0.2, 0.2)
        return self._observe()

    def _center(self, tick: int) -> float:
        """Take an integer tick and return the road center's sideways coordinate.

        The result is a float in world coordinates on the course set by reset().
        """
        slow, fast = self._phase
        return 5 * math.sin(0.075 * tick + slow) + 2 * math.sin(0.18 * tick + fast)

    def _observe(self) -> Observation:
        """Read the car and road at the current tick and return an Observation.

        This helper takes no arguments and leaves the episode at the same tick.
        """
        center = self._center(self.steps)
        return Observation(
            offset=self._position - center,
            lateral_speed=self._speed,
            road_ahead=self._center(self.steps + LOOKAHEAD) - center,
            bias=1
        )

    def step(self, steering: float) -> tuple[Observation, bool]:
        """Apply steering for one tick and return (next_observation, done).

        Pass a float in [-1, 1]. Negative steering accelerates left, positive
        steering accelerates right, and zero preserves the current sideways speed.
        The returned Observation describes the car after the move. The boolean
        done is True if the car crossed a road edge or reached TRACK_LENGTH ticks.
        Call reset() before the first step and after an episode ends.
        """
        if self.done:
            raise RuntimeError("Call reset() before stepping a new episode.")
        if not -1.0 <= steering <= 1.0:
            raise ValueError("Steering must be a number in [-1, 1].")

        self._speed += MAX_ACCELERATION * steering
        self._position += self._speed
        self.steps += 1
        obs = self._observe()
        self.off_road = abs(obs.offset) > LANE_HALF_WIDTH
        self.done = self.off_road or self.steps >= TRACK_LENGTH
        return obs, self.done

    def render(self) -> str:
        """Return a string showing the road and car at the current tick.

        After reset(), call render() with no arguments. The string marks the
        car with @, the road center with ., and the edges with |. Use
        print(env.render()) to display it.
        """
        if self._phase is None:
            raise RuntimeError("Call reset() before rendering the road.")
        center = self._center(self.steps)
        row = [" "] * 51
        for position, marker in (
            (center - LANE_HALF_WIDTH, "|"),
            (center, "."),
            (center + LANE_HALF_WIDTH, "|"),
            (self._position, "@"),
        ):
            column = round(2 * position) + len(row) // 2
            row[max(0, min(column, len(row) - 1))] = marker
        return "".join(row).rstrip()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Drive one seeded course with the expert.")
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--render", action="store_true", help="Print the road at every tick.")
    args = parser.parse_args()

    env = LaneEnv()
    observation = env.reset(seed=args.seed)
    if args.render:
        print(env.render())
    while not env.done:
        observation, _ = env.step(expert_action(observation))
        if args.render:
            print(env.render())
    outcome = "left the road" if env.off_road else "finished the course"
    print(f"Expert {outcome} in {env.steps} ticks (seed {args.seed}).")
