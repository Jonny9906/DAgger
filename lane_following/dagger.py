if __package__:
    from .lane_sim import LaneEnv, Observation, expert_action
else:
    from lane_sim import LaneEnv, Observation, expert_action
import numpy as np


def expert_policy(obs: Observation):
    return expert_action(obs)

class LearnerPolicy:
    def __init__(self):
        self.weights = np.zeros(4)

    def predict(self, obs: Observation):
        x = np.array([obs.offset, obs.lateral_speed, obs.road_ahead, 1])
        return max(-1.0, min(1.0, self.weights @ x))

    def train(self, dataset: list):
        alpha = 0.01
        X = np.array([d[0] for d in dataset])
        y = np.array([d[1] for d in dataset])

        pred = X @ self.weights
        grad = 2 / len(dataset) * X.T @ (pred - y)

        self.weights = self.weights - alpha * grad
        

def collect_data(env: LaneEnv, learner: LearnerPolicy, beta):
    rng = np.random.default_rng()
    done = False
    run = []
    obs = env.reset()
    while not done:
        ep = expert_policy(obs)
        run.append((obs, ep))
        lp = learner.predict(obs)
        if beta > rng.random():
            obs, done = env.step(ep)
        else:
            obs, done = env.step(lp)
    return run
        

def evaluate(env: LaneEnv, learner: LearnerPolicy, episodes=100):
    total = 0
    off_road = 0
    completed = 0
    for e in range(episodes):
        obs = env.reset(e)
        done = False
        while not done:
            obs, done = env.step(learner.predict(obs))
        total += env.steps
        if env.off_road:
            off_road += 1
        else:
            completed += 1
    mean = float(total) / episodes
    return mean, float(completed) / episodes, float(off_road) / episodes


        



env = LaneEnv()
l = LearnerPolicy()
print(evaluate(env, l))