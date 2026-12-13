"""Calculate WCAG contrast for the Grace and Light Cosmetic Clinic palette and each action surface."""

from pathlib import Path
import re

site = Path(__file__).resolve().parents[1]
root = re.search(r":root\s*\{([^}]+)", (site / "site.css").read_text())[1]
colors = dict(re.findall(r"--([\w-]+):\s*(#[\da-fA-F]{6})\s*;", root))

for key, r, g, b in re.findall(r"--([\w-]+):\s*rgb\((\d+) (\d+) (\d+)\)", root):
    colors[key] = "#%02X%02X%02X" % (int(r), int(g), int(b))


def luminance(hex_value):
    rgb = [int(hex_value[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb]
    return sum(v * w for v, w in zip(linear, (0.2126, 0.7152, 0.0722)))


required={'pearl':'#FAF7F2','linen':'#F1EBE3','mist':'#E7E9E2','olive':'#33403A','gilt':'#C6A977','stone':'#B8B0A4','ink':'#26231F','leaf':'#4C5A3E','grey':'#5A544D','pale':'#E8DCC2'}
assert all(colors.get(k)==v for k,v in required.items())
pairs = [(token,token,'pearl linen mist',4.5) for token in ('ink','grey','leaf','olive')] + [
    ('Action','pearl','olive ink',4.5),('Light accent','pale','olive',4.5)]
rows = [
    "# Grace and Light Cosmetic Clinic palette contrast",
    "",
    "| Element | FG | BG | Ratio | Needs | Pass |",
    "|---|---|---|---:|---:|---|",
]
failed = False
lowest = (float("inf"), "", "")
for role, fg, surfaces, needs in pairs:
    for bg in surfaces.split():
        low, high = sorted(map(luminance, (colors[fg], colors[bg])))
        ratio = (high + 0.05) / (low + 0.05)
        lowest = min(lowest, (ratio, fg, bg))
        failed |= ratio < needs
        rows.append(
            f"| {role} | {fg} {colors[fg]} | {bg} {colors[bg]} | {ratio:.2f}:1 | {needs}:1 | {'Yes' if ratio >= needs else 'No'} |"
        )
names = dict(ink="umber ink",pearl="pearl stucco",linen="villa linen",mist="garden mist",leaf="deep olive",grey="warm grey",olive="olive shade")
ratio, fg, bg = lowest
rows += ["", f"Lowest specified text pair: {names.get(fg,fg)} on {names.get(bg,bg)}, {ratio:.2f}:1."]
(site / "contrast.md").write_text("\n".join(rows) + "\n")
print("\n".join(rows))
raise SystemExit(int(failed))
