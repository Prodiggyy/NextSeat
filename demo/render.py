"""NextSeat's 50-second fictional grant review. Render with demo/requirements.txt.

An editorial animation with a compressed review period and a simulated
budget-change test. No wallet, keys, network or external assets are used.
"""
import argparse
from contextlib import contextmanager
from functools import lru_cache
from io import BytesIO
from math import ceil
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
W, H, FPS, DURATION = 1600, 900, 24, 50
PAPER, FIRE, NIGHT = 0xfffff9ed, 0xffff492f, 0xff0c0b0b
INK, MUTED, LINE, ALERT = 0xff191714, 0xff635c54, 0xffc5bdb1, 0xffad2617
BUDGET = 12_500
APPROVED, ALTERED = "$" + f"{BUDGET:,}", "$" + f"{BUDGET+1:,}"

SURFACE = sk.Surface(W, H)
C = SURFACE.getCanvas()
SAMPLE = sk.SamplingOptions(sk.FilterMode.kLinear)
HOUSE = sk.Image.open(str(SITE / "auditorium.jpg"))
MARK = sk.Image.MakeFromEncoded(sk.Data.MakeWithCopy(
    resvg_py.svg_to_bytes(svg_path=str(SITE / "mark.svg"), width=200, height=168)))
OPACITY = 1.


@lru_cache(None)
def face(weight):
    path = SITE / "fonts" / ("Anton-Regular.woff2" if weight == "display" else "DMSans.woff2")
    tt = TTFont(path)
    tt.flavor = None
    if weight != "display":
        instantiateVariableFont(tt, {"wght": weight, "opsz": 34}, inplace=True)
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


@lru_cache(512)
def measure(value, size, weight):
    f = font(size, weight)
    spacing = size * (.003 if weight == "display" else -.027)
    widths = f.getWidths(f.textToGlyphs(value))
    return sum(widths) + spacing * (len(widths) - 1), [n + spacing for n in widths]


def text(value, x, y, size=39, weight=530, color=PAPER, align="l", limit=None):
    f = font(size, weight)
    advance, widths = measure(value, size, weight)
    factor = min(1, (limit or W) / max(1, advance))
    C.save()
    C.translate(x - {"l": 0, "c": .5, "r": 1}[align] * advance * factor, y)
    C.scale(factor, factor)
    p = paint(color)
    pos = 0.
    for glyph, delta in zip(value, widths):
        C.drawString(glyph, pos, 0, f, p)
        pos += delta
    C.restore()
    return advance * factor


def clamp(x):
    return max(0., min(1., x))


def ease(x):
    q = clamp(x)
    return q*q*(3-2*q)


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


def enter(t, delay=0, distance=26, length=.50):
    f = clamp((t-delay)/length)
    return layer(ease(f*1.2), y=distance*(1-f)**3)


@lru_cache(6)
def auditorium(scale, shade):
    """Crop around the red chair and keep the type area dark."""
    s = sk.Surface(W, H)
    c = s.getCanvas()
    width = W * scale
    height = width * HOUSE.height() / HOUSE.width()
    dest = sk.Rect.MakeXYWH((W-width)*.713, (H-height)*.457, width, height)
    c.drawImageRect(HOUSE, dest, SAMPLE)
    c.drawColor(sk.ColorSetARGB(shade, 8, 6, 5))
    gradient = sk.GradientShader.MakeLinear(
        [(0, 0), (W, 0)], [0xe4080605, 0x9b080605, 0x00080605, 0x00080605],
        [0., .39, .685, 1.])
    p = sk.Paint()
    p.setShader(gradient)
    c.drawRect(sk.Rect.MakeWH(W, H), p)
    return s.makeImageSnapshot()


def logo():
    word = measure("NextSeat", 48, 775)[0]
    x = (W - 65 - word)/2
    C.drawImageRect(MARK, sk.Rect.MakeXYWH(x, 57, 54, 45.36), SAMPLE)
    text("NextSeat", x+65, 96, 48, 775)


def title(t, value, y, size=105, delay=0, width=790, color=PAPER):
    """Use the same uppercase display face and vermilion stops as the site."""
    value = value.upper()
    with enter(t, delay, 39):
        n = measure(value, size, "display")[0]
        scale = min(1, width / n)
        C.save()
        C.translate(93, y)
        C.scale(scale, scale)
        if value.endswith(".") and color == PAPER:
            body = value[:-1]
            right = text(body, 0, 0, size, "display", color)
            text(".", right + 1, 0, size, "display", FIRE)
        else:
            text(value, 0, 0, size, "display", color)
        C.restore()


def body(t, lines, y=573, delay=.25, size=42, width=759):
    for i, row in enumerate(lines):
        with enter(t, delay+i*.067, 17):
            text(row, 97, y+i*(size+12), size, 510, limit=width)


def check(x, y, color=INK):
    rule(x-10, y, x-3, y+7, color, 4)
    rule(x-3, y+7, x+12, y-10, color, 4)


# The perforations separate the changeable votes from the current decision.
LEFT, RIGHT = 964, 1450


@contextmanager
def ticket(t):
    with enter(t, .05, 46, .55):
        C.save()
        cutouts = sk.Path()
        for x in (916, 1498):
            cutouts.addCircle(x, 611, 17)
        C.clipPath(cutouts, sk.ClipOp.kDifference, True)
        rect(916, 176, 582, 563, PAPER, 17)
        rect(916, 176, 582, 21, FIRE, 17)
        rect(916, 187, 582, 8, FIRE)
        C.restore()
        text("Civic Archive", LEFT, 277, 56, 745, INK)
        rule(LEFT, 310, RIGHT, 310, LINE, 2)
        for i in range(25):
            x = LEFT + 19.9*i
            rule(x, 611, x+8, 611, LINE, 2)
        yield


def voter(name, status, y, accent=False):
    color = ALERT if accent else INK
    text(name, LEFT, y, 42, 680, color)
    if status == "Yes":
        check(RIGHT-89, y-14, color)
    text(status, RIGHT, y, 38, 610 if status == "Yes" else 510,
         MUTED if status == "No vote" else color, "r")


def ballot(t, phase):
    # The second and third rows never move when Ari's seat changes.
    with ticket(t if phase == 0 else 2):
        for y in (420, 514):
            rule(LEFT, y, RIGHT, y, LINE, 1.5)
        if phase == 0:
            with enter(t, .35):
                voter("Ari", "Yes", 388)
        elif phase == 1:
            p = ease((t-.35)/.58)
            with layer(1-p, y=-28*p):
                voter("Ari", "Yes", 388)
            with layer(p, y=28*(1-p)):
                voter("Ari", "Stepped aside", 388, True)
        elif phase == 2:
            p = ease((t-.12)/.54)
            with layer(1-p, y=-28*p):
                voter("Ari", "Stepped aside", 388, True)
            with layer(p, y=28*(1-p)):
                voter("Dee", "Yes" if t >= 3 else "No vote", 388, t < 3)
        else:
            voter("Dee", "Yes", 388)
        with enter(t if phase == 0 else 2, .54):
            voter("Bea", "Yes", 482)
        with enter(t if phase == 0 else 2, .72):
            voter("Cam", "No vote", 576)
        one = (phase == 1 and t >= .64) or (phase == 2 and t < 3)
        if phase == 3 and t >= 3:
            with enter(t, 3):
                text("Approved", LEFT, 691, 46, 735, INK)
                text(APPROVED, RIGHT, 691, 46, 735, INK, "r")
        else:
            with enter(t if phase == 0 else 2, .93):
                text("1 of 2 yes votes" if one else "2 of 2 yes votes", LEFT, 691,
                     45, 715, ALERT if one else INK)


def hero(t):
    title(t, "Replace a reviewer.", 360, 106, width=875)
    title(t, "Keep the other votes.", 478, 106, .112, width=875)
    body(t, ["A fictional panel inspired by the", "Stellar Community Fund."], 578)


def request(t):
    body(t, ["Civic Archive requests"], 266, 0, 53)
    title(t, APPROVED, 484, 201, .09, color=FIRE)
    body(t, ["To digitize 200 public records and", "publish an open index."], 586)


def original(t):
    title(t, "Three reviewers.", 366, 104)
    title(t, "Two yes votes.", 485, 104, .11)
    body(t, ["Two votes are needed for approval.", "Ari and Bea both vote yes."], 575)
    ballot(t, 0)


def leave(t):
    title(t, "Ari steps aside.", 366, 111)
    title(t, "Bea’s vote stays.", 488, 111, .10)
    body(t, ["Ari works for Civic Archive.", "Only Ari’s vote is removed."], 581)
    ballot(t, 1)


def replacement(t):
    if t < 3:
        title(t, "Dee accepts", 366, 114)
        title(t, "the seat.", 488, 114, .1)
        body(t, ["Dee still has to vote.", "Only Bea has voted yes."], 586)
    else:
        title(t-3, "Dee casts a", 366, 114)
        title(t-3, "new yes vote.", 488, 114, .10)
        body(t-3, ["Civic Archive has two votes again."], 586)
    ballot(t, 2)


def record(t):
    if t < 3:
        title(t, "A short pause.", 420, 114)
        body(t, ["Reviewers can still report a conflict."], 522)
        rule(100, 619, 771, 619, MUTED, 7)
        rule(100, 619, 100+671*ease((t-.1)/2.85), 619, FIRE, 7)
    else:
        title(t-3, "Approval", 366, 114)
        title(t-3, "recorded.", 488, 114, .1)
        body(t-3, ["The panel records the decision", "on Stellar Testnet."], 582)
    ballot(t, 3)


def dollar_test(t):
    title(t, "Would $1 more", 366, 110)
    title(t, "go through?", 488, 110, .1)
    if t < 3.5:
        body(t, ["The sponsor contract checks the", "exact budget the panel approved."], 585)
    else:
        body(t-3.5, ["In a simulation, the sponsor contract", f"rejects a copy asking for {ALTERED}."], 585)
    with ticket(t):
        text("Approved", LEFT, 423, 39, 570, INK)
        text(APPROVED, RIGHT, 425, 56, 735, INK, "r")
        rule(LEFT, 465, RIGHT, 465, LINE)
        with enter(t, 1.55):
            text("Edited copy", LEFT, 546, 39, 570, INK)
            text(ALTERED, RIGHT, 548, 56, 735, ALERT, "r")
        with layer(ease((t-.3)/.4) * (1-ease((t-3.18)/.30))):
            text("Checking the budget…", LEFT, 691, 45, 620, MUTED, limit=RIGHT-LEFT)
        with enter(t, 3.5):
            text("Rejected in simulation", LEFT, 691, 45, 710, ALERT, limit=RIGHT-LEFT)


def milestone(t):
    body(t, ["First milestone released"], 263, 0, 52)
    title(t, "1 test XLM", 442, 167, .08, color=FIRE)
    body(t, [f"The original {APPROVED} request matches.", "The sponsor contract releases the",
             "first payment on Stellar Testnet."], 540, .32, 40, 805)
    with enter(t, 1.10):
        text("No dollars or real money moved.", 97, 744, 40, 710, PAPER)


# Keep the camera fixed across the four ballot scenes so the viewer can
# follow the replacement in the first row. Times are in seconds.
SCENES = [
    (0, hero, 1., 5),
    (5.5, request, 1.24, 11),
    (11.5, original, 1.58, 100),
    (16.5, leave, 1.58, 100),
    (22.5, replacement, 1.58, 100),
    (28.5, record, 1.58, 100),
    (34.5, dollar_test, 1.58, 100),
    (42.5, milestone, 1., 5),
]


def frame(t):
    start, draw, scale, shade = next(s for s in reversed(SCENES) if t >= s[0])
    C.clear(NIGHT)
    C.drawImage(auditorium(scale, shade), 0, 0)
    logo()
    draw(t-start + (.32 if start == 0 else 0))
    return SURFACE.makeImageSnapshot()


CAPTIONS = [
    (0, 5.5, "A fictional panel inspired by the\nStellar Community Fund."),
    (5.5, 8.5, f"Civic Archive requests {APPROVED}."),
    (8.5, 11.5, "Digitize 200 public records.\nPublish an open index."),
    (11.5, 16.5, "Two of three reviewers must vote yes.\nAri and Bea both do."),
    (16.5, 22.5, "Ari works for Civic Archive and steps\naside. Only Bea’s vote still counts."),
    (22.5, 25.5, "Dee accepts the seat. Bea’s vote stays."),
    (25.5, 28.5, "Dee casts a new yes vote."),
    (28.5, 31.5, "Reviewers can still flag a conflict."),
    (31.5, 34.5, "The panel records approval on Stellar."),
    (34.5, 38, f"The sponsor contract checks the\n{APPROVED} budget."),
    (38, 42.5, f"In a simulation, it rejects a copy\nasking for {ALTERED}."),
    (42.5, 47, "On the original terms, the sponsor\nreleases 1 test XLM for milestone one."),
    (47, 50, "No dollars or real money moved."),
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
    times = (3, 8, 14, 20, 24, 27, 30, 33, 36, 40, 44, 49)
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
           "-c:v", "libx264", "-preset", "veryfast", "-threads", "3", "-pix_fmt", "yuv420p",
           "-crf", "16", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
           "-disposition:s:0", "0", "-metadata", "title=NextSeat | A fictional grant review on Stellar Testnet",
           "-movflags", "+faststart", str(destination)]
    start = time.monotonic()
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        # During each typography hold, reuse the exact same raster.
        holds = ((1, 5.5), (6.5, 11.5), (13, 16.5), (17.5, 22.5),
                 (23.5, 25.5), (26.5, 28.5), (32.5, 34.5),
                 (36.75, 37.5), (39, 42.5), (44.5, 50))
        for i in range(DURATION*FPS):
            t = i/FPS
            if not any(start_hold < t < end_hold for start_hold, end_hold in holds):
                raster = frame(t).tobytes()
            encoder.stdin.write(raster)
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
