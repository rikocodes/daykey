"""Report Movie Render Queue renders to Daykey on this computer.

Install: in Unreal, Edit > Project Settings > Plugins > Python > Startup Scripts, add this file,
then restart the editor. It needs the Python Editor Script Plugin and Movie Render Queue enabled.
Daykey must be open with the render link turned on (Settings > Render and activity).

Reports local renders (Render (Local)). Remote renders and Movie Render Graph configs are not reported.
The file has your render link token inside, so don't share it.
"""

import json
import threading
import time
import urllib.request

try:
    import unreal
except ImportError:  # Plain Python, for tests: only the helpers below are used.
    unreal = None

# Filled in when Daykey saves this file.
DEFAULT_PORT = "__PORT__"
DEFAULT_TOKEN = "__TOKEN__"

TICK_SECONDS = 2.0


# ---------- Helpers, no Unreal needed ----------


def payload(event, job, rid, frames, done, spf):
    """The report the render link expects, without empty fields."""
    out = {"event": event, "job": job, "id": rid}
    for key, value in (("frames", frames), ("done", done), ("secPerFrame", spf)):
        if value is not None:
            out[key] = value
    return out


def sec_per_frame(elapsed, done):
    """Seconds each frame has taken so far. None before the first frame."""
    if done <= 0:
        return None
    return max(0.001, elapsed / done)


def should_send(done, last_done, now, last_sent):
    """Send a progress report when the count moved and the last one is at least 2 seconds old."""
    return done != last_done and now - last_sent >= TICK_SECONDS


# ---------- Sending ----------


def _post(url, token, body):
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
        method="POST",
    )
    try:
        # No proxy: this only ever talks to this computer.
        urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=2).close()
    except Exception as error:  # Daykey may be closed; a render must never fail because of it.
        print("Daykey render link:", error)


_sends = []


def _send(body):
    if DEFAULT_PORT.startswith("__") or DEFAULT_TOKEN.startswith("__"):
        return
    thread = threading.Thread(target=_post, args=("http://127.0.0.1:%s/render" % DEFAULT_PORT, DEFAULT_TOKEN, body), daemon=True)
    # One report at a time, in order.
    if _sends:
        _sends[-1].join(2)
        del _sends[:]
    thread.start()
    _sends.append(thread)


# ---------- Watching the render queue ----------

_state = {}  # the render being reported: pipe, job, id, frames, done, started, sent, reported
_bound = set()  # executors whose finished delegates are bound
_finished_pipes = set()  # pipelines already reported as over, which may linger a few frames
_last_tick = [0.0]
_warned = [False]


def _report(event):
    if not _state or _state.get("reported"):
        return
    done = _state["frames"] if event == "done" else _state["done"]
    spf = sec_per_frame(time.time() - _state["started"], _state["done"])
    _send(payload(event, _state["job"], _state["id"], _state["frames"], done, spf))
    if event in ("done", "failed", "cancelled"):
        _state["reported"] = True


def _ending(output_data):
    """failed, cancelled (the user stopped it, which Unreal doesn't count as an error) or done."""
    if not output_data.success:
        return "failed"
    try:
        if output_data.pipeline.is_shutdown_requested():
            return "cancelled"
    except Exception:
        pass
    return "done"


def _job_finished(output_data):
    try:
        _report(_ending(output_data))
        _finished_pipes.add(output_data.pipeline.get_path_name())
    except Exception as error:
        print("Daykey render link:", error)
    # The next job in the queue starts fresh.
    _state.clear()


def _executor_finished(executor, success):
    try:
        _report("done" if success else "failed")
    except Exception as error:
        print("Daykey render link:", error)
    _state.clear()


def _running_pipeline():
    active = (
        unreal.MovieRenderPipelineState.PRODUCING_FRAMES,
        unreal.MovieRenderPipelineState.FINALIZE,
        unreal.MovieRenderPipelineState.EXPORT,
    )
    for pipeline in unreal.ObjectIterator(unreal.MoviePipeline):
        if pipeline.get_name().startswith("Default__") or pipeline.get_path_name() in _finished_pipes:
            continue
        if unreal.MoviePipelineLibrary.get_pipeline_state(pipeline) in active:
            return pipeline
    return None


def _job_name(pipeline):
    job = pipeline.get_current_job()
    name = str(job.job_name or "").strip() if job else ""
    if not name and job:
        name = str(job.sequence.export_text()).rsplit(".", 1)[-1].strip("'\"")
    return name or "Unreal render"


def _bind(executor):
    key = executor.get_path_name()
    if key in _bound:
        return
    _bound.add(key)
    executor.on_individual_job_work_finished_delegate.add_callable(_job_finished)
    executor.on_executor_finished_delegate.add_callable(_executor_finished)


def _tick(_delta):
    now = time.monotonic()
    if now - _last_tick[0] < TICK_SECONDS:
        return
    _last_tick[0] = now
    try:
        subsystem = unreal.get_editor_subsystem(unreal.MoviePipelineQueueSubsystem)
        pipeline = _running_pipeline() if subsystem.is_rendering() else None
        if pipeline is None:
            # Gone without a finished result: the render was stopped.
            if _state:
                _report("cancelled")
                _state.clear()
            return
        executor = subsystem.get_active_executor()
        if executor:
            _bind(executor)
        current, total = unreal.MoviePipelineLibrary.get_overall_output_frames(pipeline)
        pipe = pipeline.get_path_name()
        if _state and _state.get("pipe") != pipe:
            _state.clear()  # A different job is rendering now.
        if not _state:
            name = _job_name(pipeline)
            _state.update(pipe=pipe, job=name, id="ue:%s:%d" % (name, int(time.time())), frames=max(1, int(total)), done=0, started=time.time(), sent=0.0)
            _send(payload("start", name, _state["id"], _state["frames"], 0, None))
            _state["sent"] = now
            return
        if _state.get("reported"):
            return
        done = max(0, min(int(current), _state["frames"]))
        if should_send(done, _state["done"], now, _state["sent"]):
            _state["done"] = done
            _state["sent"] = now
            _report("frame")
    except Exception as error:
        _state.clear()
        if not _warned[0]:
            _warned[0] = True
            print("Daykey render link: can't read the render queue on this engine version:", error)


def register():
    if getattr(unreal, "_daykey_render_link", None) is None:
        unreal._daykey_render_link = unreal.register_slate_post_tick_callback(_tick)
        print("Daykey render link: watching Movie Render Queue")


if unreal is not None:
    try:
        register()
    except Exception as error:
        print("Daykey render link: couldn't start:", error)
