#!/usr/bin/env python3
"""Generate design/PhosphorIcons.kt from Phosphor Icons SVG sources.

Only the icons listed in ICONS are generated, so the app ships a few KB of
vector data instead of the whole icon set. Phosphor Icons are MIT licensed
(https://github.com/phosphor-icons/core/blob/main/LICENSE).

Usage (from android/):

    python3 tools/generate_phosphor_icons.py            # write the Kotlin file
    python3 tools/generate_phosphor_icons.py --print    # print to stdout only

To add an icon, append it to ICONS as "<weight>:<name>" (weights: thin, light,
regular, bold, fill, duotone — browse https://phosphoricons.com), then re-run
the script. The generated Kotlin name is the PascalCase icon name, suffixed
with the weight unless it is `regular` (so "duotone:star" becomes `StarDuotone`).
"""

from __future__ import annotations

import argparse
import re
import sys
import tarfile
import urllib.request
from pathlib import Path
from xml.etree import ElementTree

# Pinned so a regenerated file never changes shape silently.
VERSION = "2.1.1"
TARBALL = f"https://registry.npmjs.org/@phosphor-icons/core/-/core-{VERSION}.tgz"

PACKAGE = "top.luckysuxin.daytale.design"
OUTPUT = Path("app/src/main/java/top/luckysuxin/daytale/design/PhosphorIcons.kt")

# Phosphor draws on a 256 grid; the vector is scaled to this intrinsic size so an
# `Icon` without an explicit size stays in line with the rest of the UI.
DEFAULT_SIZE_DP = 24

# "<weight>:<name>"; a bare name means the regular weight.
ICONS = [
    "cloud-arrow-up",  # 云备份上传（列表行）
    "fill:cloud-check",  # 云备份成功
    "fill:cloud-slash",  # 云备份关闭
    "fill:cloud-arrow-up",  # 云备份上传（角标）
    "fill:cloud-x",  # 云备份失败
    "star-four",  # 精选 tab
    "image",  # 相册 tab
    "gear-six",  # 设置 tab
    "fill:star-four",  # 精选 tab 选中
    "fill:image",  # 相册 tab 选中
    "fill:gear-six",  # 设置 tab 选中
    "pencil-simple",  # 编辑
    "trash",  # 删除
    "plus",  # 添加
    "fill:plus",  # 添加（精选页按钮）
    "dots-three",  # 更多
    "caret-right",  # 箭头右
    "eye",  # 查看
    "fill:eye",  # 查看（精选页按钮）
    "squares-four",  # 宫格
    "slideshow",  # 时间线
    "seal-check",  # 多选
    "caret-left",  # 返回
    "star",  # 取消星标
    "fill:star",  # 星标
    "export",  # 分享
    "download-simple",  # 下载
    "info",  # 更多信息
    "x",  # 关闭
    "caret-down",  # 下拉
    "circle",  # 多选：未选中
    "fill:check-circle",  # 多选：已选中
]

# Path command -> (absolute builder call, relative builder call, arg count).
COMMANDS = {
    "M": ("moveTo", "moveToRelative", 2),
    "L": ("lineTo", "lineToRelative", 2),
    "H": ("horizontalLineTo", "horizontalLineToRelative", 1),
    "V": ("verticalLineTo", "verticalLineToRelative", 1),
    "C": ("curveTo", "curveToRelative", 6),
    "S": ("reflectiveCurveTo", "reflectiveCurveToRelative", 4),
    "Q": ("quadTo", "quadToRelative", 4),
    "T": ("reflectiveQuadTo", "reflectiveQuadToRelative", 2),
    "A": ("arcTo", "arcToRelative", 7),
    "Z": ("close", "close", 0),
}

NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


def split_icon(icon: str) -> tuple[str, str]:
    weight, _, name = icon.rpartition(":")
    return (weight or "regular", name)


def kotlin_name(icon: str) -> str:
    weight, name = split_icon(icon)
    pascal = "".join(part.capitalize() for part in name.split("-"))
    return pascal if weight == "regular" else pascal + weight.capitalize()


def fetch_svgs(icons: list[str], cache: Path) -> dict[str, bytes]:
    tarball = cache / f"phosphor-icons-core-{VERSION}.tgz"
    if not tarball.exists():
        cache.mkdir(parents=True, exist_ok=True)
        print(f"downloading {TARBALL}", file=sys.stderr)
        with urllib.request.urlopen(TARBALL) as response:
            tarball.write_bytes(response.read())

    wanted = {}
    for icon in icons:
        weight, name = split_icon(icon)
        suffix = "" if weight == "regular" else f"-{weight}"
        wanted[f"package/assets/{weight}/{name}{suffix}.svg"] = icon

    found: dict[str, bytes] = {}
    with tarfile.open(tarball) as archive:
        for member in archive.getmembers():
            if member.name in wanted:
                extracted = archive.extractfile(member)
                if extracted is not None:
                    found[wanted[member.name]] = extracted.read()

    missing = [icon for icon in icons if icon not in found]
    if missing:
        raise SystemExit(f"icon(s) not found in Phosphor Icons {VERSION}: {missing}")
    return found


def tokenize(data: str) -> list[tuple[str, str | float]]:
    """Split SVG path data into commands and numbers.

    Arc flags are single characters in SVG and may be glued to the next
    number, so they cannot go through the plain number pattern.
    """
    tokens: list[tuple[str, str | float]] = []
    index = 0
    command = ""
    arg_index = 0
    while index < len(data):
        char = data[index]
        if char in " ,\t\r\n":
            index += 1
            continue
        if char.isalpha():
            command = char
            arg_index = 0
            tokens.append(("command", char))
            index += 1
            continue
        if command.upper() == "A" and arg_index in (3, 4):
            tokens.append(("number", float(char)))
            index += 1
        else:
            match = NUMBER.match(data, index)
            if match is None:
                raise SystemExit(f"cannot parse path data at {data[index:]!r}")
            tokens.append(("number", float(match.group())))
            index = match.end()
        arg_index += 1
        if command.upper() == "A" and arg_index == 7:
            arg_index = 0
    return tokens


def number(value: float) -> str:
    text = f"{value:.6f}".rstrip("0").rstrip(".")
    if text in ("", "-0"):
        text = "0"
    return text


def literal(value: float) -> str:
    return f"{number(value)}f"


def path_calls(data: str, indent: str) -> list[str]:
    """Translate SVG path data into PathBuilder calls."""
    calls: list[str] = []
    tokens = tokenize(data)
    index = 0
    command = ""
    repeated = False
    while index < len(tokens):
        kind, value = tokens[index]
        if kind == "command":
            command = str(value)
            repeated = False
            index += 1
            if command.upper() == "Z":
                calls.append(f"{indent}close()")
                continue
        else:
            repeated = True

        upper = command.upper()
        if upper not in COMMANDS:
            raise SystemExit(f"unsupported path command {command!r} in {data!r}")
        # A repeated moveto continues as a lineto, per the SVG spec.
        absolute, relative, count = COMMANDS["L" if repeated and upper == "M" else upper]
        if count == 0:
            raise SystemExit(f"unexpected command {command!r} in {data!r}")

        values = []
        for offset in range(count):
            if index + offset >= len(tokens) or tokens[index + offset][0] != "number":
                raise SystemExit(f"truncated path data in {data!r}")
            values.append(float(tokens[index + offset][1]))
        index += count

        name = absolute if command.isupper() else relative
        if upper == "A":
            rx, ry, rotation, large_arc, sweep, x, y = values
            calls.append(
                f"{indent}{name}({literal(rx)}, {literal(ry)}, {literal(rotation)}, "
                f"{'true' if large_arc else 'false'}, {'true' if sweep else 'false'}, "
                f"{literal(x)}, {literal(y)})"
            )
        else:
            args = ", ".join(literal(v) for v in values)
            calls.append(f"{indent}{name}({args})")
    return calls


def render(icon: str, svg: bytes) -> str:
    root = ElementTree.fromstring(svg)
    view_box = [float(v) for v in root.get("viewBox", "0 0 256 256").split()]
    root_fill = root.get("fill", "currentColor")

    paths = []
    for element in root.iter():
        if not element.tag.endswith("path"):
            continue
        data = element.get("d")
        if not data:
            continue
        fill = element.get("fill", root_fill)
        stroke = element.get("stroke", "none")
        if fill == "none" and stroke == "none":
            continue
        paths.append((data, fill, stroke, float(element.get("opacity", "1"))))

    if not paths:
        raise SystemExit(f"{icon}: no drawable path")

    lines = [
        f"    val {kotlin_name(icon)}: ImageVector by lazy {{",
        "        ImageVector.Builder(",
        f'            name = "Phosphor{kotlin_name(icon)}",',
        f"            defaultWidth = {DEFAULT_SIZE_DP}.dp,",
        f"            defaultHeight = {DEFAULT_SIZE_DP}.dp,",
        f"            viewportWidth = {literal(view_box[2])},",
        f"            viewportHeight = {literal(view_box[3])},",
        "        ).apply {",
    ]

    for data, fill, stroke, opacity in paths:
        args = []
        if fill != "none":
            args.append("fill = SolidColor(Color.Black)")
            if opacity != 1:
                args.append(f"fillAlpha = {literal(opacity)}")
        if stroke != "none":
            args.append("stroke = SolidColor(Color.Black)")
            if opacity != 1:
                args.append(f"strokeAlpha = {literal(opacity)}")
            args.append("strokeLineWidth = 1f")
        lines.append("            path(")
        lines.extend(f"                {arg}," for arg in args)
        lines.append("            ) {")
        lines.extend(path_calls(data, "                "))
        lines.append("            }")

    lines.append("        }.build()")
    lines.append("    }")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--print", action="store_true", help="write to stdout")
    parser.add_argument(
        "--cache",
        default=str(Path.home() / ".cache" / "daytale-phosphor-icons"),
        help="where the downloaded tarball is kept",
    )
    args = parser.parse_args()

    svgs = fetch_svgs(ICONS, Path(args.cache))
    body = "\n\n".join(render(icon, svgs[icon]) for icon in ICONS)

    source = f"""package {PACKAGE}

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Phosphor Icons (https://phosphoricons.com) as Compose [ImageVector]s, Android only.
 *
 * Generated by `tools/generate_phosphor_icons.py` from Phosphor Icons {VERSION}
 * (MIT, https://github.com/phosphor-icons/core/blob/main/LICENSE).
 * Do not edit by hand — add the icon to the script and re-run it.
 */
object PhosphorIcons {{

{body}
}}
"""

    if args.print:
        print(source)
        return
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(source, encoding="utf-8")
    print(f"wrote {OUTPUT} ({len(ICONS)} icons)")


if __name__ == "__main__":
    main()
