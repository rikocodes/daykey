"""Drive daykey_render_link with a stand-in `unreal` module. Prints the reports it sent as JSON."""
import json
import sys
import time
import types

scenario = sys.argv[1]
sys.path.insert(0, sys.argv[2])

u = types.ModuleType("unreal")


class State:
    PRODUCING_FRAMES, FINALIZE, EXPORT, FINISHED = "P", "F", "E", "X"


class Delegate:
    def __init__(self):
        self.fns = []

    def add_callable(self, fn):
        self.fns.append(fn)

    def fire(self, *args):
        for fn in self.fns:
            fn(*args)


class Executor:
    def __init__(self):
        self.on_individual_job_work_finished_delegate = Delegate()
        self.on_executor_finished_delegate = Delegate()

    def get_path_name(self):
        return "/Engine/Transient.Executor"


class Job:
    def __init__(self, name):
        self.job_name = name


class Pipe:
    def __init__(self, name, total):
        self.name, self.total, self.cur, self.state, self.shutdown = name, total, 0, State.PRODUCING_FRAMES, False

    def get_name(self):
        return self.name

    def get_path_name(self):
        return "/Engine/Transient." + self.name

    def get_current_job(self):
        return Job(self.name)

    def is_shutdown_requested(self):
        return self.shutdown


class Output:
    def __init__(self, pipe, success):
        self.pipeline, self.success = pipe, success


world = {"pipes": [], "rendering": True, "exec": Executor()}


class Lib:
    @staticmethod
    def get_pipeline_state(p):
        return p.state

    @staticmethod
    def get_overall_output_frames(p):
        return (p.cur, p.total)


class Sub:
    def is_rendering(self):
        return world["rendering"]

    def get_active_executor(self):
        return world["exec"]


u.MovieRenderPipelineState = State
u.MoviePipelineLibrary = Lib
u.MoviePipeline = Pipe
u.MoviePipelineQueueSubsystem = Sub
u.ObjectIterator = lambda cls: list(world["pipes"])
u.get_editor_subsystem = lambda cls: Sub()
u.register_slate_post_tick_callback = lambda fn: 1
sys.modules["unreal"] = u

clock = [1000.0]
time.monotonic = lambda: clock[0]

import daykey_render_link as d  # noqa: E402

sent = []
d._send = sent.append


def tick():
    clock[0] += 3
    d._tick(0)


ex = world["exec"].on_individual_job_work_finished_delegate
if scenario == "queue":
    one = Pipe("SEQ_A", 10)
    world["pipes"] = [one]
    tick()
    one.cur = 10
    tick()
    one.state = State.FINISHED
    ex.fire(Output(one, True))
    # The next job is already producing frames by the first tick after the gap.
    two = Pipe("SEQ_B", 20)
    world["pipes"] = [one, two]
    tick()
elif scenario == "cancel":
    p = Pipe("SEQ_C", 10)
    world["pipes"] = [p]
    tick()
    p.cur = 4
    tick()
    p.shutdown = True
    ex.fire(Output(p, True))

print(json.dumps([[r["event"], r["job"]] for r in sent]))
