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
        x = np.array(obs)
        return max(-1.0, min(1.0, self.weights @ x))

    def train(self, dataset: list):
        alpha = 0.01
        X = np.array([obs for obs, _ in dataset])
        y = np.array([d[1] for d in dataset])

        self.weights = np.linalg.inv(X.T @ X) @ X.T @ y
        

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


def dagger(env, iterations):
    data = []
    learner = LearnerPolicy()
    best_score = -1
    beta = 0.5
    copy = np.zeros(4)

    for i in range(iterations):
        data.extend(collect_data(env, learner, beta ** i))
        learner.train(data)

        mean_distance, completion_rate, off_road_rate = evaluate(env, learner)

        if mean_distance > best_score:
            best_score = mean_distance
            copy = learner.weights.copy()
    learner.weights = copy

    return learner


def behavioral_cloning(env: LaneEnv, episodes: int):
    learner = LearnerPolicy()
    data = []
    for e in range(episodes):
        data.extend(collect_data(env, learner, beta = 1))
    learner.train(data)

    return learner
    
        


if __name__ == "__main__":
    env = LaneEnv()
    learner = dagger(env, iterations=1)
    mean_distance, completion_rate, off_road_rate = evaluate(env, learner)
    print(f"Mean distance: {mean_distance:.1f} / 200")
    print(f"Completion: {completion_rate:.0%}, off-road: {off_road_rate:.0%}")