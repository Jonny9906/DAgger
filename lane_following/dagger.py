"""DAgger and behavioral cloning with a linear steering policy.

Follows the Super Tux Kart experiment in Ross, Gordon and Bagnell (2011).
"""

import sys
import time
from pathlib import Path
from typing import NamedTuple

import numpy as np

SAVED_WEIGHTS = Path(__file__).resolve().parents[1] / "weights" / "dagger.npy"

if not __package__:  # Also support running lane_following/dagger.py directly.
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class LearnerPolicy:
    def __init__(self, n_features=1426):
        self.weights = np.zeros(n_features)

    def predict(self, x):
        return max(-1.0, min(1.0, float(self.weights @ np.asarray(x))))

    def train(self, dataset: list):
        """Minimize mean((Xw - y)^2) + l/2 * ||w||^2 exactly, leaving the bias unpenalized."""
        l = 1e-3
        # float32 features lose too much precision in X.T @ X.
        X = np.array([x for x, _ in dataset], dtype=np.float64)
        y = np.array([ep for _, ep in dataset])

        reg = l * np.eye(X.shape[1])
        reg[-1, -1] = 0

        # Setting the gradient 2/n * X.T @ (Xw - y) + reg @ w to zero gives A @ w = b.
        A = 2 / len(X) * (X.T @ X) + reg
        b = 2 / len(X) * (X.T @ y)
        self.weights = np.linalg.solve(A, b)


def collect_data(env, learner: LearnerPolicy, beta):
    """Drive one episode and label every visited state with the expert's action."""
    rng = np.random.default_rng()
    done = False
    run = []
    obs = env.reset()
    while not done:
        ep = env.expert_action(obs)
        x = env.features(obs)
        run.append((x, ep))
        lp = learner.predict(x)
        if beta > rng.random():
            obs, done = env.step(ep)
        else:
            obs, done = env.step(lp)
    return run


class Score(NamedTuple):
    distance: float     # Mean distance
    completion: float   # Fraction of episodes finished
    off_road: float     # Fraction of episodes that ever left the road
    departures: float   # Mean number of times the road was left per episode

    def __str__(self):
        return (f"distance {self.distance:6.1f} | finished {self.completion:4.0%} | "
                f"ever off-road {self.off_road:4.0%} | departures per lap {self.departures:5.2f}")


def drive_alone(env, learner: LearnerPolicy, seed):
    """Let the learner drive one episode without the expert."""
    obs = env.reset(seed)
    done = False
    while not done:
        obs, done = env.step(learner.predict(env.features(obs)))
    return env.distance, env.finished, env.off_road, env.departures


worker_env = None


def start_worker(make_env):
    global worker_env
    worker_env = make_env()


def worker_episode(job):
    weights, seed = job
    learner = LearnerPolicy(len(weights))
    learner.weights = weights
    return drive_alone(worker_env, learner, seed)


def evaluate(env, learner: LearnerPolicy, episodes=10, pool=None, first_seed=0):
    """Average the learner's solo episodes, spread over a pool of simulators if given."""
    seeds = range(first_seed, first_seed + episodes)
    if pool:
        rows = pool.map(worker_episode, [(learner.weights, s) for s in seeds], chunksize=1)
    else:
        rows = [drive_alone(env, learner, s) for s in seeds]
    return Score(*(float(v) for v in np.mean(np.array(rows, dtype=float), axis=0)))


def dagger(env, iterations, eval_episodes=10, pool=None):
    data = []
    learner = LearnerPolicy(env.n_features)
    best_score = None
    copy = learner.weights.copy()

    for i in range(iterations):
        # The expert drives the first round, then the learner drives alone.
        beta = 1 if i == 0 else 0
        data.extend(collect_data(env, learner, beta))
        learner.train(data)

        score = evaluate(env, learner, eval_episodes, pool)
        print(f"Round {i + 1:2} | {len(data):5} samples | {score}", flush=True)

        # Many rounds reach full distance, so rank by laps finished, then fewest departures.
        rank = (score.completion, -score.departures)
        if best_score is None or rank > best_score:
            best_score = rank
            copy = learner.weights.copy()
    learner.weights = copy

    return learner


def behavioral_cloning(env, episodes: int):
    learner = LearnerPolicy(env.n_features)
    data = []
    for e in range(episodes):
        data.extend(collect_data(env, learner, beta=1))
    learner.train(data)

    return learner


def watch(weights_file):
    """Open the race window and let a trained learner drive one lap in real time."""
    from contextlib import closing
    from supertuxkart.stk_sim import KartSteeringEnv

    learner = LearnerPolicy()
    learner.weights = np.load(weights_file)
    with closing(KartSteeringEnv(render=True, rescue_after=10)) as env:
        obs = env.reset()
        done = False
        while not done:
            start = time.monotonic()
            obs, done = env.step(learner.predict(env.features(obs)))
            time.sleep(max(0, 0.1 - (time.monotonic() - start)))
        print(f"{env.distance:.0f} m, finished={env.finished}, "
              f"left the road {env.departures} times")


def main():
    import argparse
    from contextlib import closing, nullcontext
    from functools import partial
    from multiprocessing import get_context

    parser = argparse.ArgumentParser(description="Compare BC and DAgger on SuperTuxKart.")
    parser.add_argument("--lane", action="store_true", help="Use the small lane simulator instead")
    parser.add_argument("--render", action="store_true", help="Show the race window (one lap at a time)")
    parser.add_argument("--rounds", type=int, default=20, help="DAgger rounds, and expert laps for BC")
    parser.add_argument("--eval-episodes", type=int, default=10, help="Solo laps after each round")
    parser.add_argument("--test-episodes", type=int, default=20, help="Solo laps in the final test")
    parser.add_argument("--workers", type=int, default=4, help="Simulators to test with in parallel")
    parser.add_argument("--rescue-after", type=int, default=10,
                        help="Ticks off-road before the kart is put back (0 to never do it)")
    parser.add_argument("--save", metavar="FILE", help="Save the trained DAgger weights to a .npy file")
    parser.add_argument("--watch", metavar="FILE", nargs="?", const=SAVED_WEIGHTS,
                        help="Skip training and watch saved weights drive one lap")
    args = parser.parse_args()
    if args.watch:
        watch(args.watch)
        return
    if min(args.rounds, args.eval_episodes, args.test_episodes, args.workers) < 1:
        parser.error("--rounds, --eval-episodes, --test-episodes and --workers must be positive")

    if args.lane:
        from lane_following.lane_sim import LaneEnv
        simulator = nullcontext(LaneEnv())
    else:
        from supertuxkart.stk_sim import KartSteeringEnv
        make_env = partial(KartSteeringEnv, rescue_after=args.rescue_after or None)
        simulator = closing(make_env(render=args.render))

    parallel = args.workers > 1 and not args.lane and not args.render
    workers = (get_context("spawn").Pool(args.workers, start_worker, (make_env,))
               if parallel else nullcontext())

    with simulator as env, workers as pool:
        da = dagger(env, args.rounds, args.eval_episodes, pool)
        if args.save:
            np.save(args.save, da.weights)
        bc = behavioral_cloning(env, episodes=args.rounds)

        # Seeds from 1000 up are kept for the final test.
        print(f"\nFinal test, {args.test_episodes} solo laps each")
        for name, learner in (("BC", bc), ("DAgger", da)):
            print(f"{name:6} | {evaluate(env, learner, args.test_episodes, pool, first_seed=1000)}")


if __name__ == "__main__":
    main()
