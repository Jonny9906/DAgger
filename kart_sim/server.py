"""Serve the simulator and keep every physics/inference step in Python."""

from __future__ import annotations

import json
import math
import re
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

if "." in __package__:
    from ..lane_following.lane_sim import LaneEnv, expert_action, LANE_HALF_WIDTH, LOOKAHEAD, TRACK_LENGTH
else:
    from lane_following.lane_sim import LaneEnv, expert_action, LANE_HALF_WIDTH, LOOKAHEAD, TRACK_LENGTH


STATIC = Path(__file__).with_name("static")
TYPES = {".js": "text/javascript", ".css": "text/css", ".html": "text/html",
         ".woff2": "font/woff2", ".txt": "text/plain", ".svg": "image/svg+xml"}
# Include scenery behind the starting position and beyond the finish.
FIRST = -32
LAST = TRACK_LENGTH + 90


def steering(value):
    if isinstance(value, (bool, str)):
        raise ValueError("Steering must be a number between −1 and 1.")
    try:
        action = float(value)
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError("Return a single steering value between −1 and 1.") from exc
    if not math.isfinite(action) or abs(action) > 1:
        raise ValueError(f"Steering {action} is outside [−1, 1].")
    return action


class Simulator:
    """One active rollout. A stale tab cannot advance a replacement episode."""

    def __init__(self, policy=None, seed=7):
        if policy is not None and not callable(policy):
            raise TypeError("Pass a callable that accepts one Observation.")
        self.policy = policy
        self.initial_seed = seed
        self.episode = 0
        self.lock = threading.Lock()

    def config(self):
        return dict(seed=str(self.initial_seed), model=self.policy is not None,
                    length=TRACK_LENGTH, halfWidth=LANE_HALF_WIDTH, lookahead=LOOKAHEAD)

    def start(self, data):
        driver = data.get("driver")
        if driver not in ("expert", "model", "manual", "coast", "replay"):
            raise ValueError("Unknown driver.")
        if driver == "model" and self.policy is None:
            raise ValueError("Launch with a policy before selecting Model.")
        seed = str(data.get("seed"))
        if len(seed) > 64 or not re.fullmatch(r"-?[0-9]+", seed):
            raise ValueError("Enter an integer seed.")
        actions = data.get("actions")
        if driver == "replay":
            if not isinstance(actions, list) or not 1 <= len(actions) <= TRACK_LENGTH:
                raise ValueError(f"Load a run containing 1 to {TRACK_LENGTH} actions.")
            actions = [steering(action) for action in actions]

        self.driver = driver
        self.actions = actions if driver == "replay" else None
        self.episode += 1
        self.env = LaneEnv()
        self.obs = self.env.reset(seed=int(seed))
        self.outcome = None
        # Reading LaneEnv's centerline avoids duplicating its random generator or math in JS.
        centers = [self.env._center(i) for i in range(FIRST, LAST + 1)]
        return dict(episode=self.episode, seed=str(int(seed)), first=FIRST,
                    centers=centers, state=self.state(None, None))

    def state(self, action, label):
        return dict(tick=self.env.steps, **self.obs._asdict(), steering=action,
                    expert=label, outcome=self.outcome)

    def step(self, data):
        if not self.episode or data.get("episode") != self.episode:
            raise ValueError("Another run started. Reset to reconnect.")
        if self.outcome or self.env.steps != data.get("tick"):
            raise ValueError("Run is out of sync. Reset to start again.")
        label = expert_action(self.obs)
        if self.driver == "model":
            try:
                action = steering(self.policy(self.obs))
            except Exception as exc:
                raise ValueError(f"Model failed at tick {self.env.steps}. {exc}") from exc
        elif self.driver == "manual":
            action = steering(data.get("steering"))
        elif self.driver == "replay":
            action = self.actions[self.env.steps]
        elif self.driver == "coast":
            action = 0.0
        else:
            action = label

        self.obs, done = self.env.step(action)
        if done:
            self.outcome = "off_road" if self.env.off_road else "finished"
        elif self.driver == "replay" and self.env.steps == len(self.actions):
            self.outcome = "replay_end"
        return self.state(action, label)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def send_content(self, body, kind="application/json", status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send_json(self, value, status=200):
        self.send_content(json.dumps(value, allow_nan=False).encode(), status=status)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/config":
            self.send_json(self.server.sim.config())
            return
        resource = (STATIC / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if STATIC not in resource.parents or resource.suffix not in TYPES or not resource.is_file():
            self.send_error(404)
            return
        self.send_content(resource.read_bytes(), TYPES[resource.suffix])

    def do_POST(self):
        # Only the local viewer may ask the Python policy to run.
        host = f"127.0.0.1:{self.server.server_port}"
        if (self.headers.get("Host") != host
                or self.headers.get("Origin", "http://" + host) != "http://" + host
                or self.headers.get_content_type() != "application/json"):
            self.send_error(403)
            return
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 256_000:
                self.send_error(413)
                return
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Expected a JSON object.")
            sim = self.server.sim
            with sim.lock:
                if self.path == "/start":
                    result = sim.start(data)
                elif self.path == "/step":
                    result = sim.step(data)
                else:
                    self.send_error(404)
                    return
        except ValueError as exc:
            self.send_json({"error": str(exc)}, 400)
            return
        self.send_json(result)


def run(policy=None, *, seed=7, port=0, open_browser=True):
    """Visualize policy(obs) -> steering on localhost. Blocks until Ctrl+C.

    Pass a callable for live model inference, or omit it to try the expert,
    keyboard controls and zero-steering baseline. Restarting resets LaneEnv.
    """
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        server.sim = Simulator(policy, seed)
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Kart Lab is running at {url}  (Ctrl+C to stop)", flush=True)
        if open_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
