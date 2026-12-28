# NextSeat in 50 seconds

[Watch the silent walkthrough](NextSeat.mp4) or [read the timed captions](NextSeat.srt). The MP4 includes the on-screen story and an optional English subtitle track.

This animation illustrates one recorded Stellar Testnet round with example grants. It draws on the [saved proof](../site/data/proof.json), the original chair renders and the licensed DM Sans and Newsreader Italic typefaces in the site folder. The changing offers illustrate how the three seats fit together. Time is compressed. The seven rejected attempts were simulations. No grant funds moved.

To rebuild with Python 3.11 from the project root, run

```sh
python -m pip install -r demo/requirements.txt
python demo/render.py --preview frames.png
python demo/render.py
```

The preview writes ten representative frames on one sheet. The final command writes `demo/NextSeat.mp4` and `demo/NextSeat.srt`. Rendering uses local files only. To check the transaction evidence independently, follow [the verification guide](../verify/README.md).
