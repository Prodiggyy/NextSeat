# NextSeat in 50 seconds

[Watch the film](NextSeat.mp4) or [read the timed captions](NextSeat.srt). The film is silent, with an optional English subtitle track.

Stellar Community Fund panels inspired this fictional example. The reviewers, Civic Archive and the two-vote rule belong to the demo. NextSeat has no affiliation with the fund.

Civic Archive requests $12,500 to digitize 200 public records and publish an open index. When Ari steps aside, Bea’s vote stays. Dee takes the seat and casts a new vote. The film shortens the waiting period before approval.

The sponsor contract rejects a copy asking for $12,501 in simulation. The original terms release **1 test XLM** for the first milestone on Stellar Testnet. No dollars or real money moved.

## Rebuild locally

The [renderer](render.py) uses the existing [auditorium scene](../site/auditorium.jpg), [NextSeat mark](../site/mark.svg), Anton and DM Sans. The site includes the [Anton license](../site/fonts/anton-OFL.txt) and [DM Sans license](../site/fonts/dmsans-OFL.txt).

To rebuild with Python 3.11 from the project root, run

```sh
python -m pip install -r demo/requirements.txt
python demo/render.py --preview frames.png
python demo/render.py
```

The preview places 12 representative frames on one sheet. The final command writes `demo/NextSeat.mp4` and `demo/NextSeat.srt`. Rendering uses local files only. The MP4 is 1600 × 900 at 24 frames per second.
