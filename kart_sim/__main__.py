"""Run with python3 -m kart_sim from the Implementation directory."""

import argparse
from importlib import import_module

from .server import run


def main():
    parser = argparse.ArgumentParser(description="Watch a LaneEnv policy drive a kart.")
    parser.add_argument("--seed", type=int, default=7, help="initial course seed")
    parser.add_argument("--policy", metavar="MODULE:FUNCTION",
                        help="Python callable taking one Observation and returning steering")
    parser.add_argument("--port", type=int, default=0, help="localhost port (default: automatic)")
    parser.add_argument("--no-open", action="store_true", help="print the URL without opening it")
    args = parser.parse_args()
    policy = None
    if args.policy:
        module, sep, attr = args.policy.partition(":")
        if not sep or not module or not attr:
            parser.error("use --policy module_name:function_name")
        try:
            policy = getattr(import_module(module), attr)
        except (ImportError, AttributeError) as exc:
            parser.error(str(exc))
        if not callable(policy):
            parser.error("the policy must be callable")
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    run(policy, seed=args.seed, port=args.port, open_browser=not args.no_open)


if __name__ == "__main__":
    main()
