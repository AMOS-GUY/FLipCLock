#!/usr/bin/env python3
"""Run FLIP Desklet inside a real Cinnamon session and check it.

Used by .github/workflows/desklet.yml inside the official Linux Mint
containers (linuxmintd/mint*-amd64), on a virtual X display (Xvfb, Mesa
llvmpipe). Start it through run-cinnamon.sh, which provides the display and
the D-Bus session.

It drives the desklet through Cinnamon's own D-Bus Eval method, takes
screenshots of the real Cinnamon stage, and writes everything to $OUT:
screenshots, a frame-by-frame filmstrip of one flip, the Cinnamon log, a CPU
measurement and report.md. It exits non-zero if any check fails.
"""

import ast
import json
import os
import re
import subprocess
import sys
import time

UUID = "flip-clock@amosguy"
OUT = os.path.abspath(os.environ.get("OUT", "desklet-ci"))
LOG = os.path.join(OUT, "cinnamon.log")
D = f"imports.ui.deskletManager.definitions.find(x => x.uuid === '{UUID}').desklet"

os.makedirs(OUT, exist_ok=True)
report, failures = [], []
cinnamon = None


def log(msg):
    print(msg, flush=True)
    report.append(msg)


def check(cond, msg):
    log(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)
    return cond


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def gset(schema, key, value):
    r = run(["gsettings", "set", schema, key, value])
    if r.returncode:
        log(f"warning: gsettings set {schema} {key} failed: {r.stderr.strip()}")


def ev(code, timeout=20):
    """Evaluate JavaScript in Cinnamon; returns the JSON-decoded result."""
    r = run(["gdbus", "call", "--session", "--dest", "org.Cinnamon",
             "--object-path", "/org/Cinnamon", "--method", "org.Cinnamon.Eval",
             json.dumps(code)], timeout=timeout)
    out = r.stdout.strip()
    m = re.match(r"^\((true|false), (.*)\)$", out, re.S)
    if not m:
        raise RuntimeError(f"Eval did not answer: {out} {r.stderr.strip()}")
    payload = ast.literal_eval(m.group(2))
    if m.group(1) != "true":
        raise RuntimeError(f"Eval threw: {payload}")
    return json.loads(payload) if payload else None


def evd(body):
    """Evaluate `body` with `d` bound to the desklet instance."""
    return ev(f"(() => {{ const d = {D}; {body} }})()")


def wait_for(fn, timeout, what):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception as e:  # noqa: BLE001 - keep polling
            last = e
        time.sleep(0.5)
    raise RuntimeError(f"timed out waiting for {what}: {last}")


def start_cinnamon():
    global cinnamon
    if cinnamon and cinnamon.poll() is None:
        # Stop the running Cinnamon first, as a crash or logout would.
        cinnamon.terminate()
        try:
            cinnamon.wait(timeout=20)
        except subprocess.TimeoutExpired:
            cinnamon.kill()
            cinnamon.wait()
        time.sleep(1)
    logf = open(LOG, "a")
    logf.write(f"\n===== cinnamon --replace at {time.strftime('%H:%M:%S')} =====\n")
    logf.flush()
    cinnamon = subprocess.Popen(["cinnamon", "--replace"], stdout=logf, stderr=subprocess.STDOUT)
    wait_for(lambda: ev("global.stage !== null"), 240, "Cinnamon on D-Bus")
    wait_for(lambda: evd("return !!d && d._cards.length > 0;"), 180, "the desklet")
    time.sleep(1)
    ev("delete global.__flipWall; true")
    wallpaper("dark")
    time.sleep(2)


WALLPAPERS = {
    "dark": ("#3a5068", "#121821"),
    "light": ("#f1ece3", "#d3cabb"),
}


def wallpaper(kind):
    """Paint a test wallpaper below the desklet layer. Cinnamon 6 leaves the
    wallpaper to a separate daemon that does not run in CI, and desklets sit
    above global.bottom_window_group."""
    a, b = WALLPAPERS[kind]
    ev("(() => { let w = global.__flipWall; if (!w) { w = new imports.gi.St.Widget(); global.__flipWall = w;"
       " global.bottom_window_group.insert_child_at_index(w, 0); }"
       " w.set_position(0, 0); w.set_size(global.stage.width, global.stage.height);"
       f" w.set_style('background-gradient-direction: vertical; background-gradient-start: {a};"
       f" background-gradient-end: {b};'); return true; }})()")


def shot(name, crop=None, pad=24):
    path = os.path.join(OUT, f"{name}.png")
    time.sleep(0.25)
    run(["import", "-window", "root", path])
    if crop:
        x, y, w, h = [int(v) for v in crop]
        run(["convert", path, "-crop", f"{w + 2 * pad}x{h + 2 * pad}+{max(0, x - pad)}+{max(0, y - pad)}",
             "+repage", path])
    colours = run(["identify", "-format", "%k", path]).stdout.strip()
    check(colours.isdigit() and int(colours) > 20, f"screenshot {name}.png has content ({colours} colours)")
    return path


def bounds():
    return evd("const [x, y] = d.actor.get_transformed_position(); const [w, h] = d.actor.get_transformed_size();"
               " return [x, y, w, h];")


def instrument():
    """Count card changes at the FlipCard prototype, so cards rebuilt after
    a settings change are counted too. Call again after a Cinnamon restart."""
    evd("const proto = Object.getPrototypeOf(d._cards[0].card); if (!proto.__orig) proto.__orig = proto.setValue;"
        " const orig = proto.__orig; d.__flips = 0; d.__anims = 0;"
        " proto.setValue = function (v, a) { const r = orig.call(this, v, a);"
        " if (r) { d.__flips++; if (a) d.__anims++; } return r; }; return true;")


def cpu_seconds(pid):
    with open(f"/proc/{pid}/stat") as f:
        fields = f.read().rsplit(")", 1)[1].split()
    tick = os.sysconf("SC_CLK_TCK")
    return (int(fields[11]) + int(fields[12])) / tick


def measure_cpu(seconds):
    a = cpu_seconds(cinnamon.pid)
    time.sleep(seconds)
    b = cpu_seconds(cinnamon.pid)
    return 100.0 * (b - a) / seconds


def main():
    version = run(["cinnamon", "--version"]).stdout.strip()
    log(f"# FLIP Desklet in {version}")
    renderer = run(["glxinfo", "-B"]).stdout
    m = re.search(r"OpenGL renderer string: (.*)", renderer)
    log(f"OpenGL renderer: {m.group(1) if m else 'unknown'} (virtual display, software rendering)")

    # 24-hour clock, desklet at (300, 220).
    gset("org.cinnamon.desktop.interface", "clock-use-24h", "true")
    gset("org.cinnamon", "enabled-desklets", f"['{UUID}:1:300:220']")
    gset("org.cinnamon", "next-desklet-id", "2")
    # No panel applets: they wait on system services a container lacks, and
    # the desklet does not depend on them.
    gset("org.cinnamon", "enabled-applets", "[]")

    start_cinnamon()
    running = ev(f"imports.ui.deskletManager.definitions.map(x => x.uuid)")
    check(UUID in running, f"Cinnamon reports the desklet running ({running})")

    info = evd("return { cards: d._cards.length, text: d._info.text,"
               " values: d._cards.map(c => c.card.value).join('') };")
    log(f"Desklet state: {info}")
    check(info["cards"] == 6, "clock shows six digit cards (HH:MM:SS)")
    check(len(info["text"]) > 0, f"weekday and date are shown ({info['text']})")
    shot("clock-midnight", bounds())

    # Only changed digits animate: count flips over 5 seconds.
    instrument()
    time.sleep(5.2)
    flips = evd("return [d.__flips, d.__anims];")
    check(5 <= flips[0] <= 9, f"about one card flips per second, not all six ({flips[0]} flips in 5.2 s)")
    check(flips[1] == flips[0], "every change is animated with full motion")

    # A natural burst: whatever is mid-flip at the moment of capture.
    burst = []
    for i in range(6):
        ev("true")
        time.sleep(0.11)
        burst.append(shot(f"burst-{i}", bounds()))
    run(["convert"] + burst + ["+append", os.path.join(OUT, "burst-strip.png")])

    # Frame-by-frame: freeze one flip (hours tens card) at fixed points of a
    # 600 ms flip and capture each frame, at extra-large size.
    evd("d._set('size', 'xlarge'); return true;")
    time.sleep(1.2)
    # Pause the desklet's own updates so nothing resets the frozen card.
    evd("if (d._tickId) { imports.gi.GLib.source_remove(d._tickId); d._tickId = 0; }"
        " d._refresh = function () {}; return true;")
    frames = []
    for ms in [0, 90, 180, 260, 300, 330, 380, 430, 470, 520, 576]:
        evd("const c = d._cards[0].card; c._finish(); const cur = c.value; d.__cur = cur;"
            " c.setValue(cur === '8' ? '9' : '8', { duration: 600, intensity: { bounce: 6, shade: 0.42 } });"
            f" c._timeline.stop(); c._applyFrame({ms}); return true;")
        b = bounds()
        frames.append(shot(f"frame-{ms:03d}ms", [b[0], b[1], b[3] * 0.62, b[3] * 0.62], pad=8))
        if ms == 180:
            geo = evd("const c = d._cards[0].card; const f = c._flapTop.box;"
                      " return { visible: f.visible, mapped: f.mapped, sx: f.scale_x, sy: f.scale_y };")
            check(geo["visible"] and geo["mapped"] and geo["sx"] > 1 and 0 < geo["sy"] < 1,
                  f"mid-fold top flap is shown, shortened and widened in perspective ({geo})")
        evd("const c = d._cards[0].card; c._finish(); c.setValue(d.__cur, null); return true;")
    run(["convert"] + frames + ["+append", os.path.join(OUT, "flip-filmstrip.png")])
    evd("delete d._refresh; d._set('size', 'medium'); d._refresh(true); return true;")
    time.sleep(1)

    # Modes and controls.
    evd("d.setMode('pomodoro'); return true;")
    time.sleep(1)
    p = evd("return { cards: d._cards.length, text: d._info.text, dots: d._dots.get_n_children(),"
            " values: d._cards.map(c => c.card.value).join('') };")
    check(p["cards"] == 4 and p["values"] == "2500", f"Pomodoro shows 25:00 ({p})")
    check(p["dots"] == 4, "Pomodoro shows four cycle dots")
    evd("d.toggleRun(); return true;")
    time.sleep(2.5)
    p = evd("return { status: d._pomo.status, values: d._cards.map(c => c.card.value).join('') };")
    check(p["status"] == "running" and p["values"] in ("2457", "2458"), f"Pomodoro counts down ({p})")
    evd("d.actor.hover = true; d._updateControlsVisibility(); return true;")
    shot("pomodoro-running", bounds())
    evd("d.toggleRun(); d.reset(); return true;")

    evd("d.startPreset(5); return true;")
    time.sleep(1.5)
    t = evd("return { mode: d._mode(), status: d._timer.status, left: d._timer.endsAt - Date.now(),"
            " values: d._cards.map(c => c.card.value).join('') };")
    check(t["mode"] == "timer" and t["status"] == "running" and 290000 < t["left"] <= 300000,
          f"countdown preset starts a 5-minute run ({t})")
    shot("countdown-running", bounds())

    # Cinnamon restart: the running countdown must resume, not reset.
    ends = evd("return d._timer.endsAt;")
    start_cinnamon()
    t2 = evd("return { mode: d._mode(), status: d._timer.status, endsAt: d._timer.endsAt };")
    check(t2["mode"] == "timer" and t2["status"] == "running" and t2["endsAt"] == ends,
          f"countdown survives a Cinnamon restart ({t2})")
    evd("d.reset(); d.setMode('clock'); return true;")
    time.sleep(1)

    # Context menu.
    evd("d._menu.open(false); return true;")
    time.sleep(0.8)
    shot("context-menu")
    menu = evd("return d._menu._getMenuItems().filter(i => i.label && i.actor.visible).map(i => i.label.text);")
    log(f"Context menu: {menu}")
    check(any("Open FLIP" in m for m in menu), "context menu offers Open FLIP")
    evd("d._menu.close(false); return true;")

    # Themes on dark and light wallpapers.
    gallery = []
    for theme in ["midnight", "obsidian", "amber", "cream", "ocean", "forest"]:
        evd(f"d._set('theme', '{theme}'); return true;")
        time.sleep(0.8)
        gallery.append(shot(f"theme-{theme}", bounds()))
    run(["convert"] + gallery + ["-append", os.path.join(OUT, "themes.png")])
    wallpaper("light")
    evd("d._set('theme', 'cream'); d._set('show-background', false); return true;")
    time.sleep(1)
    shot("light-wallpaper-cream-transparent", bounds())
    evd("d._set('theme', 'midnight'); return true;")
    time.sleep(0.8)
    shot("light-wallpaper-midnight-transparent", bounds())
    wallpaper("dark")
    evd("d._set('show-background', true); d._set('theme', 'midnight'); d._set('size', 'large'); return true;")
    time.sleep(1.5)
    shot("screenshot", bounds(), pad=40)

    # Reduced motion: digits change without any flip animation.
    instrument()
    evd("d._set('motion', 'reduced'); d.__flips = 0; d.__anims = 0; return true;")
    time.sleep(3.2)
    flips = evd("return [d.__flips, d.__anims];")
    check(flips[0] >= 2 and flips[1] == 0, f"reduced motion changes digits instantly ({flips[0]} changes, {flips[1]} animated)")
    evd("d._set('motion', 'system'); d._set('size', 'medium'); return true;")

    # 12-hour clock with AM/PM card.
    evd("d._set('time-format', '12'); return true;")
    time.sleep(1.2)
    twelve = evd("return d._cards.map(c => c.card.value);")
    check(twelve[-1] in ("AM", "PM") and len(twelve) == 7, f"12-hour clock adds an AM/PM card ({twelve})")
    shot("clock-12h", bounds())
    evd("d._set('time-format', 'system'); return true;")

    # Cinnamon's settings window for the desklet (validates the schema in
    # the real settings UI).
    settings = subprocess.Popen(["xlet-settings", "desklet", UUID, "-i", "1"],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    time.sleep(10)
    alive = settings.poll() is None
    shot("settings-window")
    settings.terminate()
    try:
        out, _ = settings.communicate(timeout=10)
    except subprocess.TimeoutExpired:
        settings.kill()
        out, _ = settings.communicate()
    with open(os.path.join(OUT, "xlet-settings.log"), "w") as f:
        f.write(out or "")
    check(alive and "Traceback" not in (out or ""), "Cinnamon's settings window opens for the desklet")

    # CPU: Cinnamon with the clock showing seconds, then without the desklet.
    time.sleep(2)
    with_desklet = measure_cpu(30)
    evd("d._set('motion', 'reduced'); return true;")
    time.sleep(2)
    reduced_cpu = measure_cpu(20)
    evd("d._set('motion', 'system'); d._set('show-seconds', false); return true;")
    time.sleep(2)
    minutes_cpu = measure_cpu(20)
    evd("d._set('show-seconds', true); return true;")
    evd("global.__flipTest = d; return true;")
    gset("org.cinnamon", "enabled-desklets", "[]")
    time.sleep(3)
    cleanup = ev("(() => { const d = global.__flipTest; return { removed: d._removed, tick: d._tickId,"
                 " signals: d._signals.length, cards: d._cards.length }; })()")
    check(cleanup == {"removed": True, "tick": 0, "signals": 0, "cards": 0},
          f"removing the desklet releases its timeout, signals and cards ({cleanup})")
    time.sleep(2)
    without = measure_cpu(30)
    log("CPU of the whole Cinnamon process, % of one core, software rendering (llvmpipe) on a virtual display:")
    log(f"- clock with seconds, flipping every second: {with_desklet:.1f}%")
    log(f"- clock with seconds, reduced motion (no flip animation): {reduced_cpu:.1f}%")
    log(f"- clock without seconds (one flip a minute): {minutes_cpu:.1f}%")
    log(f"- desklet removed: {without:.1f}%")

    # The Cinnamon log must hold no errors from the desklet.
    with open(LOG, errors="replace") as f:
        lines = [l.rstrip() for l in f if UUID in l or "desklet.js" in l or "flipcard.js" in l or "core.js" in l]
    bad = [l for l in lines if re.search(r"error|exception|TypeError|ReferenceError|failed", l, re.I)]
    for l in lines:
        log(f"log: {l}")
    check(not bad, f"no desklet errors in the Cinnamon log ({len(bad)} found)")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001
        failures.append(str(e))
        log(f"FAIL harness: {e}")
        try:
            shot("failure")
        except Exception:  # noqa: BLE001
            pass
    finally:
        if cinnamon and cinnamon.poll() is None:
            cinnamon.terminate()
        with open(os.path.join(OUT, "report.md"), "w") as f:
            f.write("\n".join(report) + "\n")
        print(f"\n{len(failures)} failure(s)")
        sys.exit(1 if failures else 0)
