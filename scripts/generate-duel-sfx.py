#!/usr/bin/env python3
"""Render three stereo cues locally with NumPy, SciPy and FFmpeg.

Run python -B scripts/generate-duel-sfx.py from the project root. Only these
three v1 MP3s and output/duel-sfx.json are written. Fixed seeds reproduce the
PCM. Encoded bytes may vary across libmp3lame versions.
"""
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
HELPER = Path(__file__).with_name("generate-polished-sfx.py")
spec = importlib.util.spec_from_file_location("polished_sfx", HELPER)
fx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fx)
RATE = fx.RATE
add, air, modes = fx.add, fx.air, fx.modes


def guard(track, rng):
    # Edge scrape, leather-backed wooden core, then two slightly detuned
    # groups of plate modes that beat gently as the bright partials decay.
    add(track, air(.097, rng, 850, 3700, .26, .6), .002, .58, -.38)
    add(track, air(.11, rng, 380, 3300, .03, 3), .037, .9, .12)
    add(track, modes(.34, [154, 266, 395], [.057, .05, .032],
                     [1, .64, .34], rng, .0016), .038, .47)
    add(track, modes(.76, [478, 794, 1284, 2021, 3087],
                     [.118, .153, .091, .063, .026],
                     [.51, .71, .55, .33, .17], rng, .0015), .038, .24, -.26)
    add(track, modes(.73, [786, 1293, 1906, 2591],
                     [.11, .134, .073, .04],
                     [.62, .47, .19, .12], rng, .004), .044, .17, .33)
    add(track, air(.14, rng, 300, 1450, .07, 3), .079, .42, .24)


def strike(track, rng):
    # The cutting edge sweeps down through overlapping noise bands. The
    # broad impact stays centered so the weight survives mono playback.
    add(track, air(.16, rng, 1350, 3950, .43, .8), .002, .64, -.5)
    add(track, air(.18, rng, 570, 2270, .38, .87), .018, .92, -.18)
    add(track, air(.21, rng, 185, 1140, .22, 1.7), .059, 1.28, .39)
    add(track, air(.13, rng, 870, 3710, .025, 4), .104, .84, .23)
    add(track, fx.sweep(.33, 174, 62, .055, rng, .29), .106, .45)
    add(track, modes(.31, [238, 375, 652, 1048],
                     [.048, .031, .029, .025],
                     [.8, .39, .22, .12], rng, .0018), .106, .34, .09)
    add(track, air(.23, rng, 125, 950, .07, 2.2), .114, .68, .43)
    add(track, air(.17, rng, 480, 1870, .05, 3), .139, .19, -.24)


def deal(track, rng):
    # One gesture follows the opening animation. Each card flexes, brushes
    # against the next card and settles on felt in a different position.
    for i, pan in enumerate(np.linspace(-.54, .54, 7)):
        start = .006 + i * .055 + rng.uniform(-.003, .003)
        pitch = rng.uniform(.86, 1.12)
        level = rng.uniform(.68, 1.1)
        # Uneven friction as the bent card leaves the packet.
        brush = air(.069 * pitch, rng, 1580, 4790, .26, 1.45)
        grain = np.interp(np.arange(len(brush)), np.linspace(0, len(brush), 27),
                          rng.uniform(.2, 1., 27))
        add(track, brush * grain, start, .65 * level, pan)
        add(track, air(.046, rng, 410, 1940, .16, 2), start + .011, .38 * level, pan)
        add(track, modes(.067, pitch * np.array([510, 965, 1675]),
                         [.009, .006, .004], [.9, .52, .24], rng, .001),
            start + .013, .071 * level, pan)
        add(track, air(.063, rng, 225, 1300, .04, 2.8), start + .036, .39 * level, pan)
        add(track, modes(.104, [215, 362 * pitch], [.016, .008],
                         [1, .43], rng, .002), start + .039, .061 * level, pan)
    add(track, air(.134, rng, 700, 2900, .19, 1.65), .362, .2, .38)


EFFECTS = {
    "guard": (guard, .83, 81221, -22.5, "A shield catches a glancing blow with a warm, slowly beating metal ring."),
    "strike": (strike, .49, 81222, -22.5, "A fast sweeping slash lands with a short weighted impact."),
    "deal": (deal, .51, 81223, -24.0, "Seven light paper flicks travel across the table and land on felt."),
}


def compose(key):
    render, duration, seed, target, _ = EFFECTS[key]
    track = np.zeros((round(duration * RATE), 2))
    render(track, np.random.default_rng(seed))
    # Cross-channel early reflections only. Avoid a long reverb tail when
    # multiple combat cues play in succession.
    reflection = fx.band(track[:, ::-1], 190, 2300)
    for delay, gain in [(.012, .112), (.021, -.07), (.033, .052), (.048, .038)]:
        n = round(delay * RATE)
        track[n:] += reflection[:-n] * gain
    track = fx.band(track, 55, 4150)
    track *= fx.fade(len(track), .003, .065)[:, None]
    magnitude = np.max(np.abs(track), axis=1)
    active = np.flatnonzero(magnitude > magnitude.max() * 10 ** (-50 / 20))
    track = track[:active[-1] + round(.04 * RATE)].copy()
    track *= fx.fade(len(track), 0, .032)[:, None]
    track[-round(.006 * RATE):] = 0
    loudness = float(fx.level_measure(track)["input_i"])
    gain = min(10 ** ((target - loudness) / 20),
               10 ** (-21.5 / 20) / np.sqrt(np.mean(track ** 2)),
               10 ** (-5 / 20) / np.max(np.abs(track)))
    return (track * gain).astype("<f4")


def measure(decoded):
    levels = fx.level_measure(decoded)
    mag = np.abs(decoded).max(axis=1)
    active = np.flatnonzero(mag > mag.max() * 10 ** (-50 / 20))
    energy = (np.abs(np.fft.rfft(decoded, axis=0)) ** 2).sum(axis=1)
    energy /= energy.sum()
    hz = np.fft.rfftfreq(len(decoded), 1 / RATE)
    return {
        "integratedLufs": float(levels["input_i"]),
        "meterPaddingSeconds": max(0, round(.4 - len(decoded) / RATE, 6)),
        "truePeakDb": float(levels["input_tp"]), "samplePeakDb": fx.db(mag.max()),
        "rmsDb": fx.db(np.sqrt(np.mean(decoded ** 2))),
        "energyAbove6kHzPercent": round(float(energy[hz >= 6000].sum() * 100), 5),
        "energyBelow45HzPercent": round(float(energy[hz < 45].sum() * 100), 5),
        "spectralCentroidHz": round(float(np.sum(energy * hz)), 1),
        "last2msPeakDb": fx.db(mag[-round(.002 * RATE):].max()),
        "quietTailMs": round((len(decoded) - int(active[-1]) - 1) / RATE * 1000, 2),
        "onsetMs": round(int(active[0]) / RATE * 1000, 2),
        "stereoCorrelation": round(float(np.corrcoef(decoded.T)[0, 1]), 4),
    }


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def export(key):
    path = ROOT / "assets/audio/sfx" / f"{key}-v1.mp3"
    fmt = ["-f", "f32le", "-ar", str(RATE), "-ac", "2"]
    fx.run(["ffmpeg", "-v", "error", "-y", *fmt, "-i", "-", "-c:a", "libmp3lame",
            "-b:a", "96k", "-map_metadata", "-1", str(path)], compose(key).tobytes())
    data = fx.run(["ffmpeg", "-v", "error", "-i", str(path), *fmt, "-"]).stdout
    decoded = np.frombuffer(data, dtype="<f4").reshape(-1, 2)
    metrics = measure(decoded)
    print(key, metrics)
    if (not np.isfinite(decoded).all() or metrics["truePeakDb"] > -4
            or metrics["last2msPeakDb"] > -55 or metrics["quietTailMs"] > 80
            or metrics["energyAbove6kHzPercent"] > .5 or metrics["energyBelow45HzPercent"] > 2
            or abs(metrics["integratedLufs"] - EFFECTS[key][3]) > 1.5):
        raise RuntimeError(f"Check the master for {key}")
    return {
        "id": key, "eventId": key, "title": key.title(), "version": 1, "kind": "sfx",
        "provider": "Original local synthesis", "model": None,
        "source": "scripts/generate-duel-sfx.py", "sourceSha256": digest(Path(__file__)),
        "sourceDependencies": [{"file": HELPER.relative_to(ROOT).as_posix(), "sha256": digest(HELPER)}],
        "method": "Seeded modal synthesis, filtered noise, stereo early reflections and linear mastering without external samples.",
        "description": EFFECTS[key][4], "seed": EFFECTS[key][2],
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "file": path.relative_to(ROOT).as_posix(), "seconds": round(len(decoded) / RATE, 6),
        "bytes": path.stat().st_size, "sha256": digest(path),
        "sampleRate": RATE, "channels": 2, "bitrateKbps": 96, "metrics": metrics,
    }


if __name__ == "__main__":
    metadata = ROOT / "output/duel-sfx.json"
    metadata.parent.mkdir(parents=True, exist_ok=True)
    metadata.write_text(json.dumps([export(key) for key in EFFECTS], indent=2) + "\n", encoding="utf-8")
