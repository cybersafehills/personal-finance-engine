"""Regenerates outlines.json: the app's own icons as filled outlines for iOS.

iOS symbols cannot contain strokes, and Feather icons are all strokes, so each one is
expanded here. Only needed when an icon is added or changed:

    pip install skia-pathops fonttools
    npm pack feather-icons@4.29.2 @mdi/svg@7.4.47   # unpack both into <sources>
    python3 plugins/icons/build.py <sources>/feather/icons <sources>/mdi/svg
"""
import json
import pathlib
import sys

import pathops
from fontTools.svgLib import SVGPath

SCALE = 100  # work large: the path library's curve tolerances suit big drawings

FEATHER = {
    'send': 'send', 'scan': 'maximize', 'ussd': 'hash', 'expense': 'arrow-up-right', 'income': 'arrow-down-left',
    'airtime': 'smartphone', 'wallets': 'credit-card', 'bills': 'file-text', 'utilities': 'zap',
    'transactions': 'list', 'insights': 'trending-up', 'goals': 'target', 'budgets': 'pie-chart', 'dashboard': 'home',
}
MDI = {'request': 'hand-coin', 'pay': 'cash'}


class CubicPen:
    """Writes SVG path data using only M, L, C and Z."""

    def __init__(self):
        self.out, self.at = [], (0, 0)

    def put(self, command, *points):
        self.out.append(command + ' '.join(f'{round(v / SCALE, 3):g}' for p in points for v in p))
        if points:
            self.at = points[-1]

    def moveTo(self, p):
        self.put('M', p)

    def lineTo(self, p):
        self.put('L', p)

    def curveTo(self, a, b, c):
        self.put('C', a, b, c)

    def qCurveTo(self, *points):
        for i, q in enumerate(points[:-1]):
            last = i == len(points) - 2
            end = points[-1] if last else tuple((a + b) / 2 for a, b in zip(q, points[i + 1]))
            start = self.at
            self.curveTo(tuple(s + 2 / 3 * (c - s) for s, c in zip(start, q)),
                         tuple(e + 2 / 3 * (c - e) for e, c in zip(end, q)), end)

    def closePath(self):
        self.put('Z')

    endPath = closePath


def draw(svg, path):
    SVGPath.fromstring(svg, transform=(SCALE, 0, 0, SCALE, 0, 0)).draw(path.getPen())


def outline(svg, stroke):
    path = pathops.Path()
    draw(svg.read_bytes(), path)
    if stroke:
        path.stroke(2 * SCALE, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    return path


def data(path):
    path.convertConicsToQuads()
    path.simplify(fix_winding=True)
    pen = CubicPen()
    path.draw(pen)
    return ''.join(pen.out)


def main(feather, mdi):
    icons = {}
    for name, source in FEATHER.items():
        path = outline(pathlib.Path(feather, source + '.svg'), True)
        if name == 'scan':  # the bar from the OneLedger logo, inside the app's scan frame
            draw(b'<svg xmlns="http://www.w3.org/2000/svg"><rect x="6.5" y="9.5" width="11" height="5" rx="2.5"/></svg>', path)
        icons[name] = data(path)
    for name, source in MDI.items():
        icons[name] = data(outline(pathlib.Path(mdi, source + '.svg'), False))
    pathlib.Path(__file__).with_name('outlines.json').write_text(json.dumps(icons, indent=2) + '\n')


main(*sys.argv[1:])
