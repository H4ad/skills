#!/usr/bin/env python3
"""Tile exported slide PNGs into 2x2 sheets so one image read checks 4 slides.

usage: contact-sheet.py <png-dir> <out-prefix> [slide numbers...]
Writes <out-prefix>-1.png, <out-prefix>-2.png, ... and prints their paths.
"""
import sys
from pathlib import Path

from PIL import Image

src, prefix, *nums = sys.argv[1:]
files = sorted(Path(src).glob('*.png'), key=lambda p: int(p.stem) if p.stem.isdigit() else 0)
if nums:
    files = [Path(src) / f'{n}.png' for n in nums]
for page, i in enumerate(range(0, len(files), 4), 1):
    ims = [Image.open(f) for f in files[i:i + 4]]
    w, h = ims[0].size
    sheet = Image.new('RGB', (w * 2, h * 2), 'white')
    for k, im in enumerate(ims):
        sheet.paste(im, ((k % 2) * w, (k // 2) * h))
    out = f'{prefix}-{page}.png'
    sheet.resize((w, h)).save(out)
    print(out)
