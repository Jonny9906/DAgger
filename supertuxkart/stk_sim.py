"""Standalone SuperTuxKart simulator. No dependency on dagger.py."""

import argparse
import math
import sys
import time
from contextlib import closing
from pathlib import Path
from typing import NamedTuple

import pystk2
from pystk2_gymnasium import AgentSpec
from pystk2_gymnasium.envs import STKRaceEnv

if not __package__:  # Also support running supertuxkart/stk_sim.py directly.
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from supertuxkart.preprocessing import extract_features


class KartEnv:
    """One kart, one lap. Pass steering to step(), or use the built-in bot."""

    def __init__(self, track="lighthouse", *, render=False, bot=False, limit=1500):
        self.bot = bot
        self.limit = limit
        self.done = True
        # Keep the camera active even when the game window is hidden.
        graphics = pystk2.GraphicsConfig.ld()
        graphics.render = True
        graphics.display = render
        graphics.screen_width = 800
        graphics.screen_height = 600
        self.race = STKRaceEnv(
            track=track, num_kart=1, laps=1, step_size=0.1,
            agent=AgentSpec(use_ai=bot), use_subprocess=False,
            num_cameras=1, graphics_config=graphics,
            render_mode="human" if render else None,
        )
        if track not in self.race.TRACKS:
            raise ValueError(f"Unknown track {track!r}. Choose from {self.race.TRACKS}")

    def reset(self, seed=None):
        obs, _ = self.race.reset(seed=seed)
        self.steps = 0
        self.distance = 0.0
        self.finished = self.done = False
        return obs

    def step(self, steering=None, *, rescue=False):
        if self.done:
            raise RuntimeError("Call reset() before starting a race.")
        if self.bot:
            if steering is not None:
                raise ValueError("The bot controls steering in demo mode.")
            action = None
        else:
            if steering is None or not -1 <= steering <= 1:
                raise ValueError("Pass steering between -1 and 1.")
            action = dict(steer=steering, acceleration=1.0, brake=False,
                          drift=False, fire=False, nitro=False, rescue=rescue)
        obs, _, self.finished, truncated, info = self.race.step(action)
        self.steps += 1
        self.distance = float(info["distance"])
        self.done = self.finished or truncated or self.steps >= self.limit
        return obs, self.done

    def get_image(self):
        """Copy the current camera frame (H, W, 3) without advancing the race."""
        race = self.race._stk.race
        if race is None:
            raise RuntimeError("Call reset() before requesting a camera frame.")
        frames = race.render_data
        if not frames:
            raise RuntimeError("SuperTuxKart did not render a camera frame.")
        return frames[0].image.copy()

    def close(self):
        self.race.close()


class KartObservation(NamedTuple):
    offset: float
    lateral_speed: float
    target_angle: float
    bias: float = 1.0


class KartSteeringEnv(KartEnv):
    """Expose four numeric inputs and a steering label even under learner control.

    With rescue_after=n, a kart that stays off-road for n ticks is put back on the
    centerline, like the falls in Ross et al. (2011). self.rescues counts them and
    self.departures counts every time the kart leaves the road.
    """

    n_features = 1426  # 25 x 19 pixels x 3 color channels, plus the bias

    def __init__(self, track="lighthouse", *, render=False, limit=1500, rescue_after=None):
        super().__init__(track, render=render, bot=False, limit=limit)
        self.rescue_after = rescue_after

    @staticmethod
    def _observe(state):
        # Path endpoints are in the kart frame (+x right, +z forward).
        # Aim at the first centerline point at least 12 m away in the road plane.
        points = state["paths_end"]
        x, _, z = next((p for p in points if math.hypot(p[0], p[2]) >= 12), points[-1])
        return KartObservation(float(state["center_path_distance"][0]),
                               float(state["velocity"][0]), math.atan2(x, z))

    @staticmethod
    def expert_action(obs: KartObservation) -> float:
        # Proportional steering toward the target, saturated at full lock.
        return max(-1.0, min(1.0, 1.7 * obs.target_angle))

    def reset(self, seed=None):
        self.off_road = False
        self.rescues = self.departures = self.off_ticks = 0
        return self._observe(super().reset(seed))

    def features(self, obs):
        """Return the learner's input: the camera image, not the simulator state in obs."""
        return extract_features(self.get_image())

    def _on_road(self):
        return self.race.world.karts[self.race.kart_ix].is_on_road

    def step(self, steering):
        state, done = super().step(steering)
        if self._on_road():
            self.off_ticks = 0
        else:
            self.off_road = True
            self.departures += self.off_ticks == 0
            self.off_ticks += 1  # Consecutive ticks off-road
        if self.rescue_after and self.off_ticks >= self.rescue_after and not done:
            state, done = self._rescue()
        return self._observe(state), done

    def _rescue(self):
        """Put the kart back on the road, which takes about 12 ticks of race time."""
        self.rescues += 1
        self.off_ticks = 0
        state, done = super().step(0.0, rescue=True)
        for _ in range(30):
            if done or self._on_road():
                break
            state, done = super().step(0.0)
        return state, done


def main():
    parser = argparse.ArgumentParser(description="Watch SuperTuxKart's built-in bot.")
    parser.add_argument("--track", default="lighthouse")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--headless", action="store_true")
    parser.add_argument("--limit", type=int, default=1500)
    args = parser.parse_args()
    with closing(KartEnv(args.track, render=not args.headless, bot=True,
                         limit=args.limit)) as env:
        env.reset(args.seed)
        while not env.done:
            start = time.monotonic()
            env.step()
            if not args.headless:
                time.sleep(max(0, 0.1 - (time.monotonic() - start)))
        print(f"{args.track}: {env.steps} ticks, {env.distance:.1f} m, "
              f"finished={env.finished}")


if __name__ == "__main__":
    main()
