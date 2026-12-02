"""
Makes the demo's recordings (demo/audio/*.m4a) and their waveforms (demo/audio/sounds.json).

They are soft tones, not voices: the demo never makes up anyone's voice, not even a made-up
person's. Python's standard library writes the sound; ffmpeg turns it into .m4a (AAC).
Run: python3 demo/make_audio.py
"""
import json
import math
import os
import random
import struct
import subprocess
import tempfile
import wave

RATE = 22050
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "audio")
PEAK_COUNT = 48

NOTE = {"C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.0, "A4": 440.0, "B4": 493.88, "C5": 523.25, "D5": 587.33, "E5": 659.25, "R": 0}

# Each recording: a list of (note, beats, loudness); a tempo; a seed for small wobbles.
SOUNDS = {
    "lied": (88, 3, [("G4", 1, .7), ("E4", .5, .6), ("E4", .5, .6), ("F4", 1, .7), ("D4", .5, .55), ("D4", .5, .55), ("C4", .5, .6), ("D4", .5, .6), ("E4", .5, .65), ("F4", .5, .7), ("G4", 1, .8), ("G4", 1, .8), ("G4", 1, .85), ("R", .5, 0),
                 ("G4", 1, .7), ("E4", .5, .6), ("E4", .5, .6), ("F4", 1, .7), ("D4", .5, .55), ("D4", .5, .55), ("C4", .5, .6), ("E4", .5, .65), ("G4", .5, .7), ("G4", .5, .7), ("C4", 2, .9), ("R", 1, 0)]),
    "geburtstag": (100, 7, [("C4", .75, .6), ("C4", .25, .5), ("D4", 1, .7), ("C4", 1, .65), ("F4", 1, .75), ("E4", 2, .8), ("R", .5, 0),
                       ("C4", .75, .6), ("C4", .25, .5), ("D4", 1, .7), ("C4", 1, .65), ("G4", 1, .8), ("F4", 2, .85), ("R", 1, 0)]),
    "mailbox": (120, 11, [("E4", .5, .5), ("G4", .5, .6), ("E4", .5, .45), ("R", .25, 0), ("D4", .5, .55), ("F4", .75, .7), ("R", .5, 0), ("C4", .5, .5), ("E4", 1, .6), ("R", .5, 0)]),
    "apfelkuchen": (76, 19, [("C4", 1, .5), ("E4", 1, .55), ("G4", 1, .6), ("E4", 1, .5), ("R", .5, 0), ("D4", 1, .5), ("F4", 1, .6), ("A4", 1.5, .7), ("R", .5, 0),
                         ("G4", 1, .55), ("E4", 1, .5), ("C4", 2, .6), ("R", 1, 0), ("E4", 1, .45), ("D4", 1, .5), ("C4", 2.5, .55), ("R", 1, 0)]),
}


def tone(freq, seconds, loud, rand):
    n = int(seconds * RATE)
    out = []
    wobble = rand.uniform(4.5, 5.5)
    for i in range(n):
        t = i / RATE
        # A gentle rise and fall, like a held note; a little vibrato and a few overtones.
        env = min(1, t / 0.06) * min(1, (seconds - t) / 0.12) if seconds > 0.2 else 1
        f = freq * (1 + 0.004 * math.sin(2 * math.pi * wobble * t))
        v = math.sin(2 * math.pi * f * t) + 0.35 * math.sin(4 * math.pi * f * t) + 0.12 * math.sin(6 * math.pi * f * t)
        out.append(loud * env * v / 1.5)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    info = {}
    for name, (tempo, seed, notes) in SOUNDS.items():
        rand = random.Random(seed)
        beat = 60 / tempo
        samples = [0.0] * int(0.4 * RATE)
        for note, beats, loud in notes:
            seconds = beats * beat
            if note == "R":
                samples += [0.0] * int(seconds * RATE)
            else:
                samples += tone(NOTE[note], seconds, loud * rand.uniform(0.85, 1.0), rand)
        samples += [0.0] * int(0.5 * RATE)
        with tempfile.TemporaryDirectory() as tmp:
            raw = os.path.join(tmp, f"{name}.wav")
            with wave.open(raw, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(RATE)
                w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 0.6 * 32767)) for s in samples))
            target = os.path.join(OUT, f"{name}.m4a")
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-c:a", "aac", "-b:a", "48k", target], check=True)
        size = max(1, len(samples) // PEAK_COUNT)
        raw_peaks = [max(abs(s) for s in samples[p * size:(p + 1) * size:8] or [0]) for p in range(PEAK_COUNT)]
        loudest = max(max(raw_peaks), 0.0001)
        info[name] = {"duration": round(len(samples) / RATE, 2), "peaks": [max(4, round(v / loudest * 100)) for v in raw_peaks]}
    with open(os.path.join(OUT, "sounds.json"), "w") as f:
        json.dump(info, f, indent=1)
    print("demo audio:", ", ".join(f"{k} {v['duration']}s" for k, v in info.items()))


if __name__ == "__main__":
    main()
