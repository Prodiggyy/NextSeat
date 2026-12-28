# The empty seat

[auditorium.py](auditorium.py) builds an original theater in Blender and
renders the photograph for NextSeat. Every backrest, cushion, seam and arm
pad is modeled in the script. The upholstery uses procedural materials and
the scarlet chair has individual topstitches. There are no external assets.

## Render

Use an isolated Python 3.11 environment with Blender's `bpy` 4.3.0 package.
The command line accepts the destination JPEG as the first argument. From
this directory, run the following for a preview and the full image.

```sh
python -m pip install "numpy<2" bpy==4.3.0
python auditorium.py preview.jpg --width 900 --height 540 --samples 5
python auditorium.py auditorium.jpg
```

The defaults render 2160 × 1296 pixels at 16 samples per pixel in Cycles
using up to seven CPU threads. Use `--threads 4` on smaller machines. An
existing unpacked `bpy` installation can also be provided through `BPY_PATH`.

The seat centers around 70% across the frame. A narrow portrait crop with
`object-fit: cover` and `object-position: 79% 50%` brings the chair near
the center on a 1:2 display. Keep the dark left half on wide screens.
