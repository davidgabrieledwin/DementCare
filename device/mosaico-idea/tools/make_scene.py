"""Generate the fixed, accessible 480x480 scene used on device and simulator."""

import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
objects = []
charset = "".join(chr(i) for i in range(32, 127)) + "✓…–—’éáà"


def add(kind, name, x, y, w, h, **values):
    if kind == "container" and name in (
        "green_bar",
        "amber_bar",
        "card_frame",
        "call_pill",
        "microphone",
        "preview_panel",
    ):
        values.update(bind=name + "_visible", bind_target="visible")
    objects.append(dict(type=kind, name=name, parent=-1, x=x, y=y, w=w, h=h, **values))
    return len(objects) - 1


def label(name, x, y, w, h, text, size, **values):
    style = dict(fg_color="#142C31", font_charset=charset)
    style.update(values)
    return add("label", name, x, y, w, h, text=text, font_size=size, **style)


add("button", "talk", 0, 0, 480, 480, callback="talk", bg_color="#FAFCFA", radius=0)
label("brand", 38, 28, 280, 35, "DEMENCARE", 23, fg_color="#376C70")
add("container", "green_bar", 32, 85, 416, 8, bg_color="#228443", hidden=True, radius=4)
add("container", "amber_bar", 32, 85, 416, 8, bg_color="#CB8318", hidden=True, radius=4)
add(
    "container",
    "card_frame",
    24,
    85,
    432,
    329,
    bg_color="#FAFCFA",
    border_color="#138386",
    border_width=4,
    radius=20,
    hidden=True,
)
label("title", 38, 110, 402, 132, "DemenCare", 36, font="fonts/DejaVuSans-Bold.ttf", bind="title")
label("card_title", 38, 110, 402, 132, "Aisyah", 48, font="fonts/DejaVuSans-Bold.ttf", bind="card_title", hidden=True)
label("body", 38, 250, 402, 96, "Touch the screen to talk.", 26, bind="body")
label("hint", 38, 419, 402, 32, "Your daily companion", 23, fg_color="#376C70", bind="hint")
for name, x, color, text, fg in [
    ("done", 32, "#228443", "Done ✓", "#FFFFFF"),
    ("later", 176, "#DFE5E5", "Later", "#142C31"),
    ("help", 320, "#E7912C", "Help", "#142C31"),
]:
    parent = add("button", name, x, 355, 128, 78, callback=name, bg_color=color, radius=16, hidden=True)
    item = label(name + "_label", 0, 23, 128, 40, text, 27, fg_color=fg, text_align="center", bind=name + "_label_text")
    objects[item]["parent"] = parent
pill = add("container", "call_pill", 38, 353, 270, 62, bg_color="#D9EDEC", radius=24, hidden=True)
item = label("call_status", 20, 16, 240, 36, "ringing", 28, bind="call_status")
objects[item]["parent"] = pill
mic = add("container", "microphone", 370, 23, 66, 48, bg_color="#D9EDEC", radius=16, hidden=True)
for x, y, w, h, radius in [(27, 7, 12, 21, 6), (31, 29, 4, 8, 1), (22, 37, 22, 3, 1)]:
    item = add("container", "mic_" + str(len(objects)), x, y, w, h, bg_color="#138386", radius=radius)
    objects[item]["parent"] = mic
add("button", "scan", 32, 355, 416, 56, callback="scan", bg_color="#138386", radius=16, hidden=True)
label("scan_label", 32, 368, 416, 32, "", 25, fg_color="#FFFFFF", text_align="center", bind="scan_label_text")
add(
    "container",
    "preview_panel",
    16,
    82,
    448,
    382,
    bg_color="#FAFCFA",
    border_color="#138386",
    border_width=3,
    radius=16,
    hidden=True,
)
label("preview_title", 38, 97, 404, 42, "", 27, font="fonts/DejaVuSans-Bold.ttf", bind="preview_title_text")
add(
    "image",
    "preview_image",
    80,
    155,
    320,
    180,
    image="preview_placeholder.svg",
    fit="stretch",
    bind="preview_image",
    hidden=True,
)
label("preview_guide", 38, 344, 404, 42, "", 20, text_align="center", bind="preview_guide_text")
add("button", "preview_back", 32, 399, 416, 51, callback="preview_back", bg_color="#DFE5E5", radius=14, hidden=True)
label("preview_back_label", 32, 410, 416, 32, "", 24, text_align="center", bind="preview_back_label_text")
scene = dict(
    screen="dc",
    w=480,
    h=480,
    screen_bg="#FAFCFA",
    font="fonts/DejaVuSans.ttf",
    default_font_size=28,
    swipe=False,
    objects=objects,
)
(root / "components/app_hello/ui/main.json").write_text(
    json.dumps(scene, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
)
