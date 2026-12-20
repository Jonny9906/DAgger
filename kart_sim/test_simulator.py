"""Run from Implementation with python3 -m unittest kart_sim.test_simulator."""

import math
import unittest

from .server import LaneEnv, Simulator, TRACK_LENGTH, expert_action


def step(sim, **extra):
    return sim.step(dict(episode=sim.episode, tick=sim.env.steps, **extra))


class SimulatorTests(unittest.TestCase):
    def test_rollouts_match_existing_environment(self):
        for seed in (0, 7, -12, 90210):
            for driver in ("expert", "coast"):
                with self.subTest(seed=seed, driver=driver):
                    sim = Simulator()
                    course = sim.start(dict(driver=driver, seed=str(seed)))
                    ref = LaneEnv()
                    obs = ref.reset(seed)
                    frame = course["state"]
                    self.assertIsNone(frame["steering"])
                    self.assertIsNone(frame["expert"])
                    while True:
                        self.assertEqual(frame["tick"], ref.steps)
                        self.assertEqual(course["centers"][ref.steps - course["first"]],
                                         ref._center(ref.steps))
                        for key, value in obs._asdict().items():
                            self.assertEqual(frame[key], value)
                        if ref.done:
                            break
                        label = expert_action(obs)
                        action = label if driver == "expert" else 0.0
                        obs, _ = ref.step(action)
                        frame = step(sim)
                        self.assertEqual(frame["steering"], action)
                        self.assertEqual(frame["expert"], label)
                    self.assertEqual(frame["outcome"], "off_road" if ref.off_road else "finished")
                    self.assertEqual(ref.steps == TRACK_LENGTH, driver == "expert")
                    with self.assertRaises(ValueError):
                        step(sim)

    def test_callback_gets_pre_step_observation_once(self):
        calls = []

        def policy(obs):
            calls.append(obs)
            return -0.125

        sim = Simulator(policy)
        sim.start(dict(driver="model", seed=7))
        initial = sim.obs
        self.assertEqual(calls, [])
        frame = step(sim)
        self.assertEqual(calls, [initial])
        self.assertEqual(frame["steering"], -0.125)
        self.assertEqual(frame["expert"], expert_action(initial))
        with self.assertRaises(ValueError):
            sim.step(dict(episode=sim.episode, tick=0))
        self.assertEqual(len(calls), 1)

    def test_previous_episode_cannot_advance_new_run(self):
        sim = Simulator()
        old = sim.start(dict(driver="expert", seed=1))
        sim.start(dict(driver="expert", seed=2))
        with self.assertRaises(ValueError):
            sim.step(dict(episode=old["episode"], tick=0))
        self.assertEqual(sim.env.steps, 0)

    def test_manual_and_replay_have_identical_motion(self):
        sim = Simulator()
        actions = [-1, .25, .75, 0]
        sim.start(dict(driver="manual", seed=7))
        frames = [step(sim, steering=a) for a in actions]
        sim.start(dict(driver="replay", seed=7, actions=actions))
        replay = [step(sim) for _ in actions]
        self.assertEqual(replay[-1]["outcome"], "replay_end")
        replay[-1]["outcome"] = None
        self.assertEqual(replay, frames)
        with self.assertRaises(ValueError):
            step(sim)

    def test_invalid_action_does_not_move_kart(self):
        for action in (math.inf, -math.inf, math.nan, -1.01, 2, None, "0", True):
            with self.subTest(action=action):
                sim = Simulator(lambda _: action)
                sim.start(dict(driver="model", seed=7))
                with self.assertRaisesRegex(ValueError, "Model failed at tick 0"):
                    step(sim)
                self.assertEqual(sim.env.steps, 0)

    def test_invalid_input_does_not_reset_valid_episode(self):
        sim = Simulator()
        start = sim.start(dict(driver="expert", seed=3))
        for data in (dict(driver="replay", actions=[]), dict(driver="replay", actions=[1.1]),
                     dict(driver="replay", actions=[0] * (TRACK_LENGTH + 1)),
                     dict(driver="model"), dict(driver="expert", seed="7.2"),
                     dict(driver="expert", seed=""), dict(driver="bad")):
            with self.subTest(data=data), self.assertRaises(ValueError):
                sim.start({"seed": 7, **data})
        self.assertEqual(sim.episode, start["episode"])
        self.assertEqual(step(sim)["tick"], 1)


if __name__ == "__main__":
    unittest.main()
