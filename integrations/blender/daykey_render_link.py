"""Report animation renders to Daykey on this computer.

Install: Edit > Preferences > Add-ons > Install from Disk, pick this file, then enable it.
Daykey must be open with the render link turned on (Settings > Render and activity).
Only animation renders are reported; single stills are left alone.
"""

bl_info = {
    "name": "Daykey Render Link",
    "author": "Daykey",
    "version": (1, 0, 0),
    "blender": (3, 6, 0),
    "location": "Preferences > Add-ons",
    "description": "Shows animation render progress in the Daykey render queue",
    "category": "Render",
}

import json
import os
import threading
import time
import urllib.request

import bpy
from bpy.app.handlers import persistent

# Filled in when Daykey saves this file; editable in the add-on preferences.
DEFAULT_PORT = "__PORT__"
DEFAULT_TOKEN = "__TOKEN__"

_state = {}
_sends = []


def _setting(name, fallback):
    addon = bpy.context.preferences.addons.get(__name__)
    value = getattr(addon.preferences, name, None) if addon and addon.preferences else None
    return value or fallback


def _post(url, token, payload):
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
        method="POST",
    )
    try:
        # No proxy: this only ever talks to this computer.
        urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=2).close()
    except Exception as error:  # Daykey may be closed; a render must never fail because of it.
        print("Daykey render link:", error)


def _send(event, wait=False):
    port = _setting("port", DEFAULT_PORT)
    token = _setting("token", DEFAULT_TOKEN)
    if port.startswith("__") or token.startswith("__"):
        return
    payload = {
        "event": event,
        "job": _state["job"],
        "id": _state["id"],
        "frames": _state["frames"],
        "done": _state["done"],
    }
    if _state["done"]:
        payload["secPerFrame"] = max(0.001, (time.time() - _state["started"]) / _state["done"])
    thread = threading.Thread(target=_post, args=("http://127.0.0.1:%s/render" % port, token, payload))
    # One report at a time, in order.
    if _sends:
        _sends[-1].join(2)
        del _sends[:]
    thread.start()
    _sends.append(thread)
    if wait:
        thread.join(3)


@persistent
def _init(scene, *_):
    name = os.path.splitext(os.path.basename(bpy.data.filepath))[0] or "Untitled"
    step = max(1, scene.frame_step)
    _state.clear()
    _state.update(
        job=name,
        id="blender:%d:%s:%f" % (os.getpid(), name, time.time()),
        frames=len(range(scene.frame_start, scene.frame_end + 1, step)),
        done=0,
        started=time.time(),
    )


@persistent
def _written(scene, *_):
    # Fires after each frame of an animation is saved, never for a single still.
    if not _state:
        return
    _state["done"] += 1
    _send("frame")


@persistent
def _complete(scene, *_):
    if _state.get("done"):
        _send("done", wait=True)
    _state.clear()


@persistent
def _cancel(scene, *_):
    if _state.get("done"):
        _send("cancelled", wait=True)
    _state.clear()


class DaykeyLinkPreferences(bpy.types.AddonPreferences):
    bl_idname = __name__

    port: bpy.props.StringProperty(name="Port", default=DEFAULT_PORT)
    token: bpy.props.StringProperty(name="Token", default=DEFAULT_TOKEN, subtype="PASSWORD")

    def draw(self, context):
        self.layout.prop(self, "port")
        self.layout.prop(self, "token")


_HANDLERS = (
    ("render_init", _init),
    ("render_write", _written),
    ("render_complete", _complete),
    ("render_cancel", _cancel),
)


def register():
    bpy.utils.register_class(DaykeyLinkPreferences)
    for name, handler in _HANDLERS:
        getattr(bpy.app.handlers, name).append(handler)


def unregister():
    for name, handler in _HANDLERS:
        handlers = getattr(bpy.app.handlers, name)
        if handler in handlers:
            handlers.remove(handler)
    bpy.utils.unregister_class(DaykeyLinkPreferences)


if __name__ == "__main__":
    register()
