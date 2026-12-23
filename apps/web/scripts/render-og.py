#!/usr/bin/env python3
"""Renders the TEMPORARY share image public/og.png (1200x630): a phone outline and the package name in block letters.
Standard library only, so it needs no font and no package. The real picture waits for the approved design.

    python3 -I apps/web/scripts/render-og.py [out.png]
"""
import os
import struct
import sys
import zlib

W, H = 1200, 630
BACKGROUND, INK, SCREEN = (24, 24, 27), (244, 244, 245), (39, 39, 42)

# 5x7 bitmaps of the letters the name needs
GLYPHS = {
    "p": ("11110", "10001", "10001", "11110", "10000", "10000", "10000"),
    "h": ("10000", "10000", "10110", "11001", "10001", "10001", "10001"),
    "o": ("00000", "00000", "01110", "10001", "10001", "10001", "01110"),
    "n": ("00000", "00000", "10110", "11001", "10001", "10001", "10001"),
    "e": ("00000", "00000", "01110", "10001", "11111", "10000", "01110"),
    "s": ("00000", "00000", "01111", "10000", "01110", "00001", "11110"),
    "i": ("00100", "00000", "01100", "00100", "00100", "00100", "01110"),
    "m": ("00000", "00000", "11010", "10101", "10101", "10101", "10101"),
    "-": ("00000", "00000", "00000", "11111", "00000", "00000", "00000"),
}


def rounded(pixels, x0, y0, x1, y1, radius, colour):
    for y in range(y0, y1):
        cy = min(max(y + 0.5, y0 + radius), y1 - radius)
        for x in range(x0, x1):
            cx = min(max(x + 0.5, x0 + radius), x1 - radius)
            if (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius * radius:
                pixels[y][x] = colour


def word(pixels, text, x, y, scale, colour):
    for i, letter in enumerate(text):
        left = x + i * 6 * scale
        for row, bits in enumerate(GLYPHS[letter]):
            for column, bit in enumerate(bits):
                if bit == "1":
                    rounded(pixels, left + column * scale, y + row * scale, left + (column + 1) * scale, y + (row + 1) * scale, 0, colour)


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png(pixels):
    raw = b"".join(b"\0" + bytes(v for pixel in row for v in pixel) for row in pixels)
    header = struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)  # 8-bit RGB
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main(argv):
    out = argv[1] if len(argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "og.png")
    pixels = [[BACKGROUND] * W for _ in range(H)]
    rounded(pixels, 110, 65, 360, 565, 46, INK)  # the frame
    rounded(pixels, 118, 73, 352, 557, 38, SCREEN)  # the screen
    rounded(pixels, 193, 88, 277, 112, 12, BACKGROUND)  # the island
    rounded(pixels, 190, 536, 280, 544, 4, INK)  # the home indicator
    word(pixels, "phone-sim", 450, 265, 12, INK)
    with open(out, "wb") as handle:
        handle.write(png(pixels))
    print("wrote", os.path.normpath(out))


if __name__ == "__main__":
    main(sys.argv)
