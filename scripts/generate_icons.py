from PIL import Image, ImageDraw

# Palette chosen for this specific tool: a "precision trimming / editor's mark" feel.
BG = (15, 61, 62)        # deep teal
ACCENT = (201, 162, 39)  # brass/gold — the "cut" line and kept tokens
FADE = (58, 99, 100)     # muted teal — the trimmed-away tokens
CREAM = (240, 236, 224)  # kept-token fill

def make_icon(size, path):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = size * 0.22
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=BG)

    # Row of tokens (dots) getting trimmed — kept ones solid cream, trimmed ones faded/dashed.
    n = 5
    kept = 3
    cy = size * 0.62
    dot_r = size * 0.07
    start_x = size * 0.20
    gap = size * 0.16
    for i in range(n):
        cx = start_x + i * gap
        color = CREAM if i < kept else FADE
        rr = dot_r if i < kept else dot_r * 0.75
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=color)

    # Diagonal "cut" mark (scissors line) between kept and trimmed tokens.
    cut_x = start_x + (kept - 0.5) * gap
    d.line(
        [(cut_x, size * 0.22), (cut_x + size * 0.10, size * 0.42)],
        fill=ACCENT,
        width=max(1, int(size * 0.045)),
    )
    d.line(
        [(cut_x, size * 0.42), (cut_x + size * 0.10, size * 0.22)],
        fill=ACCENT,
        width=max(1, int(size * 0.045)),
    )

    img.save(path)

for s in (16, 48, 128):
    make_icon(s, f"/home/claude/paritok-trim/icons/icon{s}.png")

print("done")
