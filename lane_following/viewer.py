import time

import streamlit as st

if __package__:
    from .lane_sim import LaneEnv, expert_action
else:
    from lane_sim import LaneEnv, expert_action

st.title("Expert lane driving")
st.caption("Car @ · Road center . · Lane edges |")
seed = st.number_input("Course seed", min_value=0, value=0, step=1)

if st.button("Run expert"):
    env = LaneEnv()
    obs = env.reset(seed=int(seed))
    display = st.empty()
    status = st.empty()
    display.code(env.render(), language=None)
    while not env.done:
        obs, _ = env.step(expert_action(obs))
        display.code(env.render(), language=None)
        status.write(f"Step {env.steps} / 200")
        time.sleep(0.05)
    if env.off_road:
        st.warning("The expert left the road.")
    else:
        st.success("Course completed.")
