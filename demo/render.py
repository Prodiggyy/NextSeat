"""NextSeat motion explainer. Run from any directory after installing demo/requirements.txt."""
import argparse
from contextlib import contextmanager
from functools import lru_cache
from io import BytesIO
import json
from math import ceil, pi, sin
from pathlib import Path
import subprocess
import time

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
import imageio_ffmpeg as ff
import resvg_py
import skia as sk


HERE = Path(__file__).resolve().parent
SITE = HERE.parent / "site"
PROOF = json.loads((SITE / "data" / "proof.json").read_text(encoding="utf-8"))
STEP = {s["id"]: s for s in PROOF["steps"]}
GRANTS = PROOF["grants"]
NAMES = PROOF["names"]
COUNT = len(PROOF["setup"]) + sum(s["status"] == "SUCCESS" for s in STEP.values())
REJECTED = sum(s["status"] == "REJECTED" for s in STEP.values())
DECISION = STEP["record-archive"]
FRESH = STEP["approve-archive"]

# This is a timed adaptation of the captured run, not an interactive replay.
assert PROOF["network"] == "stellar:testnet"
assert [STEP[k]["states"][0]["votes"] for k in ("ari-garden", "leave-archive",
        "accept-archive", "approve-archive")] == [3, 2, 2, 3]
assert [v["rank"] for v in STEP["leave-atlas"]["states"]] == [4, 3, 5]
assert [v["votes"] for v in PROOF["awards"]] == [3, 3, 5]
assert STEP["replay"]["code"] == 15 and STEP["challenge"]["code"] == 13
assert PROOF["delay"] == 6 and FRESH["ledger"] + 6 <= DECISION["ledger"]
assert COUNT == 22 and REJECTED == 7

W, H, FPS, DURATION = 1600, 900, 24, 50
SURFACE = sk.Surface(W, H)
C = SURFACE.getCanvas()
SAMPLE = sk.SamplingOptions(sk.FilterMode.kLinear)
CHAIRS = {file.stem: sk.Image.open(str(file)) for file in (SITE / "seats").glob("*.png")}
MARK = sk.Image.MakeFromEncoded(sk.Data.MakeWithCopy(
    resvg_py.svg_to_bytes(svg_path=str(SITE / "mark.svg"), width=144, height=144)))
INK, MUTED, PAPER = 0xff201f28, 0xff62616b, 0xfff9f9f5
IRIS, VIOLET, LILAC = 0xff5038ca, 0xff4229bc, 0xffebe9fa
GREEN, LEAF, PLUM = 0xff216445, 0xffd8ef91, 0xff302368
LIGHT, LINE, FOG, WHITE = 0xffdad4ff, 0xffdcdbe1, 0xffeeede8, 0xffffffff
DARKLINE, AMBER = 0xff7562d8, 0xff8d500c
OPACITY = 1.


@lru_cache(None)
def face(weight):
    serif = weight == "i"
    path = SITE / "fonts" / ("Newsreader-Italic.woff2" if serif else "DMSans.woff2")
    tt = TTFont(path)
    tt.flavor = None
    instantiateVariableFont(tt, {"wght": 440 if serif else weight, "opsz": 64 if serif else 34},
                            inplace=True)
    out = BytesIO()
    tt.save(out)
    return sk.Typeface.MakeFromData(sk.Data.MakeWithCopy(out.getvalue()))


@lru_cache(None)
def font(size, weight):
    f = sk.Font(face(weight), size)
    f.setHinting(sk.FontHinting.kNone)
    f.setSubpixel(True)
    f.setEdging(sk.Font.Edging.kAntiAlias)
    return f


def paint(color, alpha=1):
    p = sk.Paint(Color=color, AntiAlias=True)
    p.setAlphaf(OPACITY * alpha)
    return p


def rect(x, y, w, h, col, radius=0):
    if w > 0 and h > 0:
        C.drawRoundRect(sk.Rect.MakeXYWH(x, y, w, h), radius, radius, paint(col))


def rule(x, y, X, Y, col, width=2):
    p = paint(col)
    p.setStrokeWidth(width)
    p.setStrokeCap(sk.Paint.kRound_Cap)
    C.drawLine(x, y, X, Y, p)


def circle(x, y, r, col):
    if r > 0:
        C.drawCircle(x, y, r, paint(col))


def text(value, x, y, size=36, weight=540, color=INK, align="l", tracking=None, limit=None):
    value = str(value)
    f = font(size, weight)
    if tracking is None:
        tracking = size * (-.038 if size >= 60 else -.014)
    widths = f.getWidths(f.textToGlyphs(value))
    advance = sum(widths) + tracking * (len(widths)-1)
    factor = min(1, (limit or W) / max(1, advance))
    C.save()
    C.translate(x - {"l": 0, "c": .5, "r": 1}[align] * advance * factor, y)
    C.scale(factor, factor)
    p = paint(color)
    pos = 0.
    for glyph, delta in zip(value, widths):
        C.drawString(glyph, pos, 0, f, p)
        pos += delta + tracking
    C.restore()
    return advance * factor


def label(s, x, y, col=MUTED, align="l"):
    text(s.upper(), x, y, 21, 690, col, align, 2.15)


def clamp(x):
    return max(0., min(1., x))


def ease(x):
    q = clamp(x)
    return q*q*(3-2*q)


def out(x):
    return 1 - (1-clamp(x))**4


@contextmanager
def layer(alpha=1., x=0., y=0.):
    global OPACITY
    previous = OPACITY
    OPACITY *= clamp(alpha)
    C.save()
    C.translate(x, y)
    try:
        yield
    finally:
        C.restore()
        OPACITY = previous


def enter(t, delay=0, rise=32, length=.62):
    f = (t-delay)/length
    return layer(ease(f*1.55), y=rise*(1-out(f)))


def check(x, y, color, size=12):
    rule(x-size*.85, y, x-size*.23, y+size*.58, color, size*.29)
    rule(x-size*.23, y+size*.58, x+size*.88, y-size*.62, color, size*.29)


def seat(key, x, bottom, width, shadow=True):
    height = width * 760 / 620
    if shadow:
        p = paint(PLUM, .14)
        p.setMaskFilter(sk.MaskFilter.MakeBlur(sk.BlurStyle.kNormal_BlurStyle, width*.032))
        C.drawOval(sk.Rect.MakeXYWH(x-width*.37, bottom-width*.098, width*.74, width*.1), p)
    C.drawImageRect(CHAIRS[key], sk.Rect.MakeXYWH(x-width*.5, bottom-height, width, height),
                    SAMPLE, paint(WHITE))


def vote(name, state, x, y, color=GREEN):
    text(name, x, y, 37, 680, INK, "c")
    if state == "Voted yes":
        check(x-60, y+33, color, 10)
        text(state, x+12, y+42, 26, 600, color, "c")
    else:
        text(state, x, y+42, 26, 540, color, "c")


def headline(t, one, two, body, width=690, x=91, y=341, tag=None, size=99):
    if tag:
        with enter(t, .02):
            label(tag, x+5, y-126, IRIS)
    with enter(t, .07):
        text(one, x, y, size, 600, limit=width)
    with enter(t, .16):
        text(two, x, y+112, size+9, "i", IRIS, limit=width)
    for i, row in enumerate(body):
        with enter(t, .37+.055*i, 20):
            text(row, x+4, y+202+49*i, 38, 465, MUTED, limit=width)


def demo_flag(t, words, x, y, width):
    with enter(t, .8, 22):
        rect(x, y, width, 59, LILAC, 12)
        text(words, x+23, y+40, 29, 650, VIOLET, limit=width-46)


def panel(t, after=False):
    if not after:
        headline(t, "Can Ari’s", "vote count?",
                 ["Ari and Bea voted to fund Civic Archive.", "But Ari works there."],
                 649, tag="01    /    Grant review", size=119)
    else:
        headline(t, "Ari steps aside.", "Bea’s vote stays.",
                 ["This grant needs two yes votes.", "NextSeat invites Dee to replace Ari."],
                 654, tag="02    /    A conflict of interest", size=96)
        demo_flag(t, "Test   /   An empty seat blocks approval", 95, 671, 642)
    change = ease((t-.12)/.58) if after else 0
    rect(791, 181, 720, 548, LILAC, 35)
    text("Civic Archive", 831, 247, 35, 650)
    tally = 1 if change >= .5 else 2
    text(f"{tally} of 2 yes votes", 1468, 245, 29, 650, AMBER if tally == 1 else IRIS, "r")
    for i, (key, name, status) in enumerate([("iris","Ari","Voted yes"),
                                             ("center","Bea","Voted yes"),
                                             ("stone","Cam","No vote")]):
        x = 925+i*224
        with enter(2 if after else t, .27+i*.12, 45):
            bottom = 574 - (18 if i==1 else 0)
            with layer(1-change if i==0 else 1, y=-55*change if i==0 else 0):
                seat(key, x, bottom, 230)
                vote(name, status, x, 631, MUTED if i==2 else GREEN)
    if after:
        with layer(change, y=(1-change)*30):
            seat("open", 925, 574, 230)
            vote("Dee", "Invited", 925, 631, AMBER)


def match(t):
    shift = ease((t-3.30)/.74)
    with enter(t):
        label("03    /    Ari leaves all three grants", 95, 207, LIGHT)
    with enter(t, .11):
        text("Three open seats.", 92, 322, 90, 590, PAPER, limit=685)
    with enter(t, .20):
        text("One grant each.", 92, 426, 97, "i", LEAF, limit=675)
    with layer(1-ease((t-3.04)/.4), y=-18*shift):
        for i, line in enumerate(["If Dee takes Civic Archive,", "only Flo can review the other two."]):
            with enter(t, .36+i*.06):
                text(line, 96, 537+i*50, 39, 465, PAPER)
    with layer(ease((t-3.56)/.40), y=25*(1-shift)):
        for i, line in enumerate(["NextSeat invites Eli instead.", "Now Dee and Flo can take one each."]):
            text(line, 96, 537+i*50, 39, 465, PAPER)
    with enter(t, .25):
        label("Grant", 849, 243, LIGHT)
        label("Invited", 1456, 243, LIGHT, "r")
        for i, grant in enumerate(GRANTS):
            y = 327+i*126
            rule(849, y-59, 1464, y-59, DARKLINE, 1.6)
            text(grant, 849, y+14, 40, 565, PAPER)
            rule(1147, y, 1247, y, DARKLINE, 2.5)
        rule(849, 646, 1464, 646, DARKLINE, 1.6)
    # Move the two unaccepted offers together as the third vacancy opens.
    for i, name in enumerate(("Dee", "Flo")):
        y = 327 + (i+shift)*126
        with enter(t, .38+i*.09):
            rect(1280, y-41, 183, 82, PAPER, 41)
            text(name, 1371, y+14, 39, 660, PLUM, "c")
    with layer(shift, x=50*(1-shift)):
        rect(1280, 286, 183, 82, LEAF, 41)
        text("Eli", 1371, 341, 39, 660, PLUM, "c")
    with layer(1-shift):
        with enter(t, .60):
            text("Open", 1371, 593, 36, 530, LIGHT, "c")


def accepted(t):
    headline(t, "Eli joins", "the panel.",
             ["Eli must cast a fresh vote.", "So far, only Bea has voted yes."],
             680, tag="04    /    Civic Archive", size=118)
    demo_flag(t, "Test   /   One vote isn’t enough", 95, 673, 586)
    with enter(t, .08, 55, .86):
        circle(1142, 445, 301, LILAC)
        seat("mint", 1143, 669, 377+8*ease(t/4))
    with enter(t, .46):
        rect(1035, 667, 214, 61, WHITE, 31)
        text("Eli   /   No vote", 1142, 708, 31, 640, VIOLET, "c")


def waiting(t):
    with enter(t):
        label("05    /    Civic Archive", 97, 203, IRIS)
    with enter(t, .09):
        text("Eli votes yes.", 92, 318, 103, 595)
    with enter(t, .20):
        text("Time to flag a conflict.", 92, 422, 107, "i", IRIS, limit=1010)
    with enter(t, .27):
        text("Bea + Eli", 1486, 304, 46, 630, INK, "r")
        text("2 of 2 yes votes", 1486, 359, 35, 565, GREEN, "r")
    x, y, span = 122, 584, 1356
    progress = clamp((t-1.18)/4.36)
    with enter(t, .41):
        rule(x, y, x+span, y, LINE, 5)
        rule(x, y, x+span*progress, y, IRIS, 5)
        for i in range(7):
            pos = x+span*i/6
            done = progress*6 >= i
            pulse = sin(pi*clamp((progress*6-i)*1.8))
            circle(pos, y, 17+7*pulse, IRIS if done else LINE)
            if done:
                check(pos, y, WHITE, 8)
            else:
                circle(pos, y, 11, PAPER)
        text("Second yes vote", x-15, 660, 32, 610)
        text(f"Ledger {FRESH['ledger']:,}", x-15, 704, 31, 500, MUTED)
        text("Review ends", x+span+15, 660, 32, 610, INK, "r")
        text(f"Ledger {FRESH['states'][0]['ready']:,}", x+span+15, 704, 31, 500, MUTED, "r")
    with layer(1-ease((t-5.03)/.35)):
        demo_flag(t, "Test   /   Too early to record", 546, 658, 508)
    with layer(ease((t-5.42)/.3)):
        text("Ready to record", 800, 698, 33, 620, GREEN, "c")


def registered(t):
    headline(t, "Civic Archive", "gets approval.",
             ["NextSeat checks the votes and records", "the decision. Anyone can verify it."],
             658, tag="06    /    On Stellar Testnet", size=98)
    with enter(t, .1, 59, .77):
        x = 822
        rect(x+9, 186, 651, 551, 0xffdad8ed, 18)
        rect(x, 174, 651, 551, WHITE, 18)
        label("Final decision", x+46, 240, GREEN)
        text(GRANTS[0], x+43, 323, 64, 595)
        rule(x+45, 354, x+606, 354, LINE, 2)
        for i, (key, value) in enumerate([
            ("Approved by", "Eli + Bea"), ("Ledger", f"{DECISION['ledger']:,}"),
            ("Transaction ID", DECISION["tx"][:9]+"…"+DECISION["tx"][-7:])]):
            y = 418+i*69
            with enter(t, .41+i*.18, 18):
                text(key, x+46, y, 31, 500, MUTED)
                text(value, x+603, y, 32, 650, INK, "r")
        with enter(t, 1.35, 16):
            rect(x+45, 600, 561, 83, 0xffe5f3e8, 13)
            check(x+84, 642, GREEN, 14)
            text("Recorded", x+118, 654, 36, 660, GREEN)
            text("01 / 03", x+574, 653, 29, 550, GREEN, "r")


def replay(t):
    with enter(t):
        label("07    /    Final decisions", 95, 206, LIGHT)
    with enter(t, .1):
        text("Can it count twice?", 92, 322, 96, 590, PAPER, limit=900)
    with enter(t, .33):
        text("Only once.", 1498, 319, 77, "i", LEAF, "r", limit=499)
    with enter(t, .50):
        text("In a test, NextSeat blocked a second entry for Civic Archive.",
             96, 397, 36, 500, PAPER, limit=1404)
    for i, (name, signers, sid) in enumerate(zip(
            GRANTS, ["Eli + Bea", "Dee + Bea", "Flo + Cam"],
            ["record-archive", "record-garden", "record-atlas"])):
        y = 527 + i*90
        with enter(t, .73+i*.44, 23):
            rule(96, y-58, 1500, y-58, DARKLINE)
            check(119, y-12, LEAF, 15)
            text(name, 170, y, 40, 610, PAPER)
            text(signers, 723, y, 37, 535, PAPER)
            text(f"Ledger {STEP[sid]['ledger']:,}", 1498, y, 34, 510, LIGHT, "r")


def ending(t):
    headline(t, "Follow", "every vote.",
             [f"See {COUNT} actions on Stellar Testnet", f"and {REJECTED} blocked attempts in simulations."],
             690, tag="08    /    Example grants only", size=116)
    with enter(t, .60):
        rect(95, 665, 417, 77, IRIS, 17)
        text("Open Activity log", 125, 715, 33, 630, WHITE)
        x, y = 459+4*sin(t*2.8), 704
        rule(x-16, y, x+12, y, WHITE, 3.7)
        rule(x-1, y-13, x+12, y, WHITE, 3.7)
        rule(x-1, y+13, x+12, y, WHITE, 3.7)
    with enter(t, .06, 50):
        circle(1152, 454, 302, LILAC)
    for i, (key, x, base, width) in enumerate([
            ("stone", 1360, 605, 247), ("center", 1122, 588, 258), ("mint", 993, 693, 293)]):
        with enter(t, .15+i*.11, 80, .96):
            seat(key, x+sin(i+1)*9*ease(t/5), base, width)


SCENES = [
    (0, lambda t: panel(t), PAPER, "Grant review", "ari-garden"),
    (5.5, lambda t: panel(t, True), PAPER, "Ari steps aside", "leave-archive"),
    (11.5, match, IRIS, "Replacements", "leave-atlas"),
    (19.5, accepted, PAPER, "Eli joins", "accept-archive"),
    (25, waiting, PAPER, "Two yes votes", "approve-archive"),
    (32, registered, LILAC, "Final decision", "record-archive"),
    (38.5, replay, IRIS, "Duplicate check", None),
    (44.5, ending, PAPER, "Activity log", None),
]


def frame(t):
    i = max(k for k, scene in enumerate(SCENES) if scene[0] <= t)
    start, draw, bg, title, key = SCENES[i]
    C.clear(bg)
    local = t-start
    dark = bg == IRIS
    fg, soft, quiet = (PAPER, LIGHT, DARKLINE) if dark else (INK, MUTED, LINE)
    draw(local)
    if dark:
        rect(93, 51, 48, 48, PAPER, 11)
        C.drawImageRect(MARK, sk.Rect.MakeXYWH(99, 57, 36, 36), SAMPLE)
    else:
        C.drawImageRect(MARK, sk.Rect.MakeXYWH(92, 52, 45, 45), SAMPLE)
    text("NextSeat", 151, 89, 41, 770, fg, tracking=-2.3)
    circle(1075, 75, 7, LEAF if dark else GREEN)
    text("Stellar Testnet   /   Animated walkthrough", 1502, 85, 26, 535, soft, "r", limit=405)
    rule(96, 126, 1502, 126, quiet, 1.6)
    rule(96, 798, 1502, 798, quiet, 3)
    rule(96, 798, 96+1406*t/DURATION, 798, LEAF if dark else IRIS, 4)
    text(f"{i+1:02}   /   {len(SCENES):02}        {title}", 96, 853, 27, 600, fg)
    if key:
        label_text = f"Ledger {STEP[key]['ledger']:,}"
    else:
        label_text = "Three awards recorded" if i == 6 else "Testnet only    /    No grant funds moved"
    text(label_text, 1502, 853, 27, 520, soft, "r")
    # Short page-turn transitions only at major changes in background.
    if i+1 < len(SCENES) and SCENES[i+1][2] != bg:
        q = ease((t-SCENES[i+1][0]+.36)/.36)
        if q:
            rect(W*(1-q), 0, W*q, H, SCENES[i+1][2])
            rect(W-(W+15)*q, 0, 15, H, LEAF)
    return SURFACE.makeImageSnapshot()


CAPTIONS = [
    (0, 5.5, "Ari and Bea voted to fund Civic Archive.\nCan Ari’s vote count if Ari works there?"),
    (5.5, 8.55, "Ari steps aside. Only Bea’s vote counts."),
    (8.55, 11.5, "Two votes needed. NextSeat invites Dee."),
    (11.5, 15, "Two more seats open.\nIf Dee says yes, both need Flo."),
    (15, 19.5, "One grant per replacement.\nInviting Eli frees Dee and Flo."),
    (19.5, 25, "Eli accepts the seat. Ari’s vote is gone.\nOnly Bea has voted yes so far."),
    (25, 28.5, "Eli votes yes. There’s still time\nto report a conflict."),
    (28.5, 32, "A test confirms it’s too early\nto record the decision."),
    (32, 38.5, "NextSeat checks Bea’s and Eli’s votes.\nAnyone can verify the decision on Stellar."),
    (38.5, 41.5, "NextSeat blocks a duplicate in a test."),
    (41.5, 44.5, "Each grant has one final decision."),
    (44.5, 50, f"The Activity log shows {COUNT} Testnet actions\nand {REJECTED} blocked attempts in simulations."),
]

assert CAPTIONS[0][0] == 0 and CAPTIONS[-1][1] == DURATION
assert all(a[1] == b[0] for a, b in zip(CAPTIONS, CAPTIONS[1:]))
assert all(len(s.splitlines()) <= 2 and max(map(len, s.splitlines())) <= 42
           and len(s) <= 17 * (b - a) for a, b, s in CAPTIONS)


def captions():
    def stamp(t):
        return f"00:00:{int(t):02},{round(t*1000)%1000:03}"
    path = HERE / "NextSeat.srt"
    path.write_text("".join(f"{i+1}\n{stamp(a)} --> {stamp(b)}\n{s}\n\n"
                            for i, (a, b, s) in enumerate(CAPTIONS)), encoding="utf-8")
    return path


def preview(path):
    times = (3, 8, 13.6, 17.9, 22, 28, 31, 36, 42.5, 47.5)
    sheet = sk.Surface(1440, 405*ceil(len(times)/2))
    for i, t in enumerate(times):
        dst = sk.Rect.MakeXYWH((i%2)*720, (i//2)*405, 720, 405)
        sheet.getCanvas().drawImageRect(frame(t), dst, sk.SamplingOptions(sk.CubicResampler.Mitchell()))
    sheet.makeImageSnapshot().save(str(path), sk.kPNG)


def render():
    destination = HERE / "NextSeat.mp4"
    cmd = [ff.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
           "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-i", str(captions()), "-map", "0:v:0", "-map", "1:s:0", "-an",
           "-c:v", "libx264", "-preset", "veryfast", "-threads", "4", "-pix_fmt", "yuv420p",
           "-crf", "16", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
           "-disposition:s:0", "0", "-metadata", "title=NextSeat | A grant review on Stellar Testnet",
           "-movflags", "+faststart", str(destination)]
    start = time.monotonic()
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(DURATION*FPS):
            encoder.stdin.write(frame(i/FPS).tobytes())
            if i % (FPS*5) == 0:
                print(f"{i//FPS} seconds rendered", flush=True)
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("Video encoder failed")
    print(f"{destination.name}  {destination.stat().st_size:,} bytes  {time.monotonic()-start:.1f}s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="write a PNG contact sheet instead of a movie")
    args = parser.parse_args()
    if args.preview:
        preview(args.preview)
    else:
        render()
