"""Standalone SuperTuxKart simulator. No dependency on dagger.py."""

import argparse
import time
from contextlib import closing

from pystk2_gymnasium import AgentSpec
from pystk2_gymnasium.envs import STKRaceEnv


class KartEnv:
    """One kart, one lap. Pass steering to step(), or use the built-in bot."""

    def __init__(self, track="lighthouse", *, render=False, bot=False, limit=1500):
        self.bot = bot
        self.limit = limit
        self.done = True
        self.race = STKRaceEnv(
            track=track, num_kart=1, laps=1, step_size=0.1,
            agent=AgentSpec(use_ai=bot), use_subprocess=False,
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

    def step(self, steering=None):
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
                          drift=False, fire=False, nitro=False, rescue=False)
        obs, _, self.finished, truncated, info = self.race.step(action)
        self.steps += 1
        self.distance = float(info["distance"])
        self.done = self.finished or truncated or self.steps >= self.limit
        return obs, self.done

    def close(self):
        self.race.close()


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
