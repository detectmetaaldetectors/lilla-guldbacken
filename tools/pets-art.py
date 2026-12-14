#!/usr/bin/env python3
"""Maakt de spelplaatjes voor de dierenwinkel uit de aangeleverde magenta-plaatjes.

Gebruik: python3 tools/pets-art.py <map met bronplaatjes> [controleblad.png]
Schrijft naar src/assets/game/*.webp. De bronnamen staan hieronder in SRC.
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

SRC = {
    'sad': '30c012ae-image.jpg',        # 2x1: sippe kat | (oude sippe hond, niet gebruikt)
    'dogitems': 'cd912ac9-image.jpg',   # 3x2
    'catitems': 'aabaa79e-image.jpg',   # 3x2
    'dog': '0674ee13-image.jpg',
    'maja': 'ba8d107b-image.jpg',
    'room': 'ea698d25-image.jpg',
    'catposes': 'aeee7240-image.jpg',   # 3x2
    'dogposes': '65f888ce-image.jpg',   # 3x2
    'basket': 'bdf82230-image.jpg',     # 2x1: lege mand | sippe Vallhund
    'catwalk': 'fad04853-image.jpg',    # 4x1
    'dogwalk': '8e1c99f0-image.jpg',    # 4x1
}
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'assets', 'game')


def key(path):
    """Magenta achtergrond weghalen, kleur ontmengen, paarse rand dempen."""
    im = np.asarray(Image.open(path).convert('RGB')).astype(float)
    corners = np.concatenate([im[:20, :20].reshape(-1, 3), im[:20, -20:].reshape(-1, 3), im[-20:, :20].reshape(-1, 3), im[-20:, -20:].reshape(-1, 3)])
    bg = np.median(corners, 0)
    d = np.linalg.norm(im - bg, axis=2)
    a = np.clip((d - 55) / (130 - 55), 0, 1)
    solid = a > 0.5
    lab, _ = ndimage.label(~solid)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    outside = np.isin(lab, list(edge))
    # ingesloten gaten in achtergrondkleur (bijv. binnen de lus van de riem)
    holes, n = ndimage.label(d < 45)
    sizes = ndimage.sum(np.ones_like(d), holes, range(1, n + 1))
    big = np.zeros(n + 1, bool); big[1:] = sizes > 40
    hole = ndimage.binary_dilation(big[holes], iterations=3)
    a = np.where(outside | hole, a, 1.0)
    a = np.where(a < 0.04, 0, a)
    aa = np.maximum(a, 1e-3)[..., None]
    c = np.clip((im - (1 - aa) * bg) / aa, 0, 255)
    m = (a < 0.999) & (a > 0)
    spill = np.clip(np.minimum(c[..., 0], c[..., 2]) - c[..., 1], 0, None)
    c[..., 0] = np.where(m, c[..., 0] - spill, c[..., 0]); c[..., 2] = np.where(m, c[..., 2] - spill, c[..., 2])
    return Image.fromarray(np.dstack([c, a * 255]).astype(np.uint8), 'RGBA')


def bbox(img):
    return img.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()


def crop(img, box=None, pad=4):
    if box: img = img.crop(box)
    b = bbox(img)
    return img.crop((max(b[0] - pad, 0), max(b[1] - pad, 0), min(b[2] + pad, img.width), min(b[3] + pad, img.height)))


def cells(img, cols, rows):
    W, H = img.size
    return [img.crop((c * W // cols, r * H // rows, (c + 1) * W // cols, (r + 1) * H // rows)) for r in range(rows) for c in range(cols)]


def shrink(img, px=1):
    """Rand een stukje naar binnen halen (laatste paarse of donkerrode randje weg)."""
    a = img.getchannel('A')
    e = a
    for _ in range(px): e = e.filter(ImageFilter.MinFilter(3))
    a = Image.fromarray(np.minimum(np.asarray(a), np.asarray(e.filter(ImageFilter.GaussianBlur(0.8)))))
    img = img.copy(); img.putalpha(a)
    return img


def fit(img, maxh=None, maxw=None):
    s = 1
    if maxh: s = min(s, maxh / img.height)
    if maxw: s = min(s, maxw / img.width)
    return img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)


# ---- kattenvacht bijkleuren naar Kanelbulle ----
def _lab(img): return np.asarray(img.convert('RGB').convert('LAB')).astype(float)
def _hsv(img): return np.asarray(img.convert('RGB').convert('HSV')).astype(float)
def _fur(img):
    h = _hsv(img); H = h[..., 0] * 360 / 255; S = h[..., 1] / 255
    return (np.asarray(img)[..., 3] > 230) & (H > 5) & (H < 45) & (S > 0.3)
def fur_stats(img):
    L = _lab(img); m = _fur(img)
    return [(L[..., c][m].mean(), L[..., c][m].std()) for c in range(3)]
def recolor(img, src, ref, xmax=1.0):
    """Oranje/bruine vacht van img (statistiek src) naar die van Kanelbulle (ref). xmax: alleen links daarvan."""
    L = _lab(img); h = _hsv(img); H = h[..., 0] * 360 / 255; S = h[..., 1] / 255
    w = np.clip((S - 0.15) / 0.2, 0, 1) * np.clip(1 - np.abs(H - 24) / 26, 0, 1)
    if xmax < 1: w[:, int(img.width * xmax):] = 0
    w = np.asarray(Image.fromarray((w * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(float) / 255
    out = L.copy()
    for c in range(3):
        (mr, sr), (ms, ss) = ref[c], src[c]
        out[..., c] = L[..., c] * (1 - w) + ((L[..., c] - ms) * (sr / ss) + mr) * w
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'LAB').convert('RGB')
    res.putalpha(img.getchannel('A'))
    return res


def align(frames):
    """Loopframes op elkaar leggen aan de hand van het bovenlijf (de poten bewegen)."""
    ref = np.asarray(frames[0]).astype(float); top = int(ref.shape[0] * 0.6)
    R = ref[:top, :, 3] / 255 * ref[:top, :, :3].mean(2)
    out = [frames[0]]
    for f in frames[1:]:
        A = np.asarray(f).astype(float); F = A[:top, :, 3] / 255 * A[:top, :, :3].mean(2)
        best = (1e18, 0, 0)
        for step, span in ((4, 40), (1, 4)):
            _, bx, by = best
            for dy in range(by - span // 2, by + span // 2 + 1, step):
                for dx in range(bx - span, bx + span + 1, step):
                    e = np.abs(np.roll(np.roll(F, dy, 0), dx, 1)[30:-30, 50:-50] - R[30:-30, 50:-50]).mean()
                    if e < best[0]: best = (e, dx, dy)
        n = Image.new('RGBA', f.size, (0, 0, 0, 0)); n.alpha_composite(f, (max(best[1], 0), max(best[2], 0)), (max(-best[1], 0), max(-best[2], 0)))
        out.append(n)
    bb = None
    for n in out:
        b = bbox(n); bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
    return [n.crop(bb) for n in out]


def main(src_dir, sheet=None):
    p = lambda k: os.path.join(src_dir, SRC[k])
    out = {}
    kanel = fur_stats(Image.open(os.path.join(OUT, 'cat.webp')).convert('RGBA'))

    out['shop-maja'] = fit(crop(shrink(key(p('maja')))), maxh=160)
    out['dog'] = fit(crop(shrink(key(p('dog')))), maxh=256)

    names = ['pet-dogfood', 'pet-antler', 'pet-ball', 'pet-leash', 'pet-dogbed', 'pet-dogbowl']
    for n, c in zip(names, cells(key(p('dogitems')), 3, 2)): out[n] = fit(crop(shrink(c)), 192, 192)
    names = ['pet-catfood', 'pet-shrimp', 'pet-mouse', 'pet-scratch', 'pet-brush', 'pet-waterbowl']
    for n, c in zip(names, cells(key(p('catitems')), 3, 2)): out[n] = fit(crop(shrink(c)), 192, 192)

    sad = cells(key(p('sad')), 2, 1)[0]
    out['cat-sad'] = fit(crop(shrink(recolor(sad, fur_stats(sad), kanel))), maxw=256)

    basket, dogsad = cells(key(p('basket')), 2, 1)
    out['pet-catbed-empty'] = fit(crop(shrink(basket, 6)), maxw=191)
    out['dog-sad'] = fit(crop(shrink(dogsad)), maxw=256)

    # houdingen: één schaal per vel, zodat de dieren onderling even groot blijven
    cp = cells(key(p('catposes')), 3, 2); st = fur_stats(key(p('catposes')))
    for n, c, xm in zip([None, None, 'cat-eat', 'cat-play', 'cat-scratch', 'cat-sleep'], cp, [1, 1, 1, 1, 0.56, 1]):
        if n: out[n] = crop(shrink(recolor(c, st, kanel, xm)))
    dp = cells(key(p('dogposes')), 3, 2)
    for n, c in zip([None, None, 'dog-eat', 'dog-play', 'dog-lie', 'dog-bed'], dp):
        if n: out[n] = crop(shrink(c))
    for k in ('cat-eat', 'cat-play', 'cat-scratch', 'cat-sleep', 'dog-eat', 'dog-play', 'dog-lie', 'dog-bed'):
        out[k] = out[k].resize((round(out[k].width * 0.36), round(out[k].height * 0.36)), Image.LANCZOS)

    for who, k in (('cat', 'catwalk'), ('dog', 'dogwalk')):
        sheet_img = key(p(k)); fr = cells(sheet_img, 4, 1)
        if who == 'cat':
            st = fur_stats(sheet_img); fr = [recolor(f, st, kanel) for f in fr]
        fr = align([shrink(f) for f in fr])
        for i, f in enumerate(fr): out[f'{who}-walk{i + 1}'] = fit(f, maxh=200)

    # kamer: ruiten doorzichtig
    im = np.asarray(Image.open(p('room')).convert('RGB')).astype(float)
    d = np.linalg.norm(im - np.array([255, 0, 255.]), axis=2)
    a = np.clip((d - 60) / 80, 0, 1)
    # halfdoorzichtige randjes ontdoen van magenta (anders een roze lijntje langs de ruiten)
    aa = np.maximum(a, 0.05)[..., None]
    c = np.clip((im - (1 - aa) * np.array([255, 0, 255.])) / aa, 0, 255)
    m = a < 0.999
    spill = np.clip(np.minimum(c[..., 0], c[..., 2]) - c[..., 1], 0, None)
    c[..., 0] = np.where(m, c[..., 0] - spill, c[..., 0]); c[..., 2] = np.where(m, c[..., 2] - spill, c[..., 2])
    room = Image.fromarray(np.dstack([c, a * 255]).astype(np.uint8), 'RGBA').resize((1400, 600), Image.LANCZOS)
    out['room-wide'] = room

    for n, i in out.items():
        i.save(os.path.join(OUT, n + '.webp'), quality=88, method=6)
        print(f'{n:18s} {i.size}')
    if sheet:
        ims = [(n, i) for n, i in out.items() if n != 'room-wide']
        cols = 8; cw = 200; ch = 210
        s = Image.new('RGBA', (cols * cw, ((len(ims) + cols - 1) // cols) * ch), (36, 64, 52, 255))
        for k, (n, i) in enumerate(ims):
            j = fit(i, 190, 190); s.alpha_composite(j, (k % cols * cw + (cw - j.width) // 2, k // cols * ch + ch - 10 - j.height))
        s.save(sheet)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
