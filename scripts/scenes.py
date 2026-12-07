"""Compose the simple testing scenes from the licensed PNG assets."""
from pathlib import Path
from PIL import Image, ImageDraw

scenes = [
    ("book", "pencil", "ball"),
    ("coat", "hat", "shoe"),
    ("bike", "bus", "car"),
    ("sun", "snowman", "umbrella"),
]
palette = [
    ("#edebda", "#d2bc97", "#eadbb9"),
    ("#e8ece9", "#cfd4c4", "#dce9da"),
    ("#e0ebed", "#d2d9d1", "#c0cbcc"),
    ("#cfeaf2", "#eef5f4", "#d9eaeb"),
]
media = Path("public/media")
for index, (objects, (sky, floor, shadow)) in enumerate(zip(scenes, palette)):
    image = Image.new("RGBA", (660, 340), sky)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 186, 660, 340), fill=floor)
    for x, y, key in zip((.22, .51, .79), (.66, .36, .66), objects):
        cx, cy = round(x * 660), round(y * 340)
        icon = Image.open(media / f"{key}.png").convert("RGBA").resize((112, 112), Image.Resampling.LANCZOS)
        draw.ellipse((cx - 58, cy + 47, cx + 58, cy + 68), fill=shadow)
        image.alpha_composite(icon, (cx - 56, cy - 56))
    image.convert("RGB").save(media / f"scene-{index}.png", optimize=True)
