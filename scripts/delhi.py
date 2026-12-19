"""Rebuild the offline simulation map from a BBBike NewDelhi OSM extract."""
from collections import defaultdict
from heapq import heappop, heappush
from math import dist, inf
from pathlib import Path
import json
import sys

import osmium
from shapely.geometry import LineString, box

WEB = Path(__file__).resolve().parents[1] / "src" / "web"
# Longitude, latitude. DUSIB 028 publishes the two axes in reverse.
SITES = {
    "motia": (28, 77.2080388, 28.65183907),
    "fatehpuri": (11, 77.22433, 28.66077),
    "yamuna": (98, 77.24495, 28.66140),
}
BAZAAR = (77.2195122, 28.6581722)
EXTENT = box(-20, -20, 7020, 4420)
ROADS = {"residential", "unclassified", "primary", "secondary", "tertiary",
         "trunk", "living_street", "service", "motorway"}


def project(lon, lat):
    """Local equirectangular grid in metres, north up, centred on Old Delhi."""
    return round(3500 + (lon - 77.2265) * 97600), round(2200 + (28.6579 - lat) * 111195)


def nearby(node):
    p = node.location
    return p.valid() and 77.181 < p.lon < 77.275 and 28.631 < p.lat < 28.678


def ways(path):
    stream = osmium.FileProcessor(path).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY))
    for way in stream:
        if len(way.nodes) < 2:
            continue
        if not any(nearby(way.nodes[i]) for i in (0, len(way.nodes) // 2, -1)):
            continue
        coords = {n.ref: project(n.lon, n.lat) for n in way.nodes if n.location.valid()}
        if len(coords) >= 2:
            yield way.tags, coords, [n.ref for n in way.nodes if n.ref in coords]


def connect(tags, ids, coords, graph):
    if any(tags.get(key) in ("private", "no") for key in ("motor_vehicle", "access", "vehicle", "motorcar")):
        return
    if tags.get("service") in ("parking_aisle", "driveway"):
        return
    implied = tags.get("junction") == "roundabout" or tags.get("highway") == "motorway"
    direction = tags.get("oneway", "yes" if implied else "no")
    for a, b in zip(ids, ids[1:]):
        length = dist(coords[a], coords[b])
        if direction != "-1":
            graph[a].append((b, length))
        if direction not in ("yes", "true", "1"):
            graph[b].append((a, length))


def routes(graph, coords):
    """One shortest-path tree from the road node closest to Naya Bazaar."""
    def nearest(point):
        node = min(coords, key=lambda n: dist(coords[n], point))
        if dist(coords[node], point) > 75:
            raise ValueError(f"No mapped road near {point}")
        return node

    start = nearest(project(*BAZAAR))
    costs, parent = {start: 0}, {}
    queue = [(0, start)]
    while queue:
        cost, node = heappop(queue)
        if cost > costs[node]:
            continue
        for other, length in graph[node]:
            total = cost + length
            if total < costs.get(other, inf):
                costs[other] = total
                parent[other] = node
                heappush(queue, (total, other))

    stops = {}
    for key, (code, lon, lat) in SITES.items():
        point = project(lon, lat)
        node = nearest(point)
        metres = round(costs[node])
        path = [coords[node]]
        while node != start:
            node = parent[node]
            path.append(coords[node])
        line = LineString(path[::-1]).simplify(3)
        if not EXTENT.contains(line):
            raise ValueError(f"Route to {key} leaves the map")
        stops[key] = dict(code=code, point=point, metres=metres, route=svg_path(line))
    return coords[start], stops


def svg_path(line):
    return "M" + " ".join(f"{round(x)},{round(y)}" for x, y in line.coords)


def layer(tags, road):
    if road in ("trunk", "primary", "motorway"):
        return "arterial"
    if road in ("secondary", "tertiary"):
        return "main"
    if road in ROADS or road == "pedestrian":
        return "street"
    if tags.get("railway") == "rail" and not tags.get("service"):
        return "rail"
    if tags.get("waterway") == "river":
        return "river"
    if tags.get("natural") == "water":
        return "water"
    if tags.get("historic") == "castle":
        return "fort"
    if tags.get("leisure") in ("park", "garden", "pitch") or tags.get("landuse") in (
            "grass", "forest", "recreation_ground", "meadow") or tags.get("natural") in ("wood", "scrub"):
        return "green"
    if tags.get("landuse") in ("railway", "industrial", "commercial", "retail"):
        return "blocks"


def basemap(layers):
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7000 4400" fill="none" stroke-linejoin="round" stroke-linecap="round">',
           '<title>Old Delhi · © OpenStreetMap contributors, ODbL 1.0</title>',
           '<rect width="7000" height="4400" fill="#eeede7"/>']
    for kind, color in (("blocks", "#e6e4dc"), ("green", "#cce6c9"), ("fort", "#ebd3bd"), ("water", "#acd9eb")):
        svg.extend(f'<path fill="{color}" d="{shape}"/>' for shape in layers[kind])
    for kind, color, width in (
        ("river", "#acd9eb", 126), ("street", "#fff", 13), ("rail", "#cac6bc", 9),
        ("main", "#dcd9cc", 38), ("arterial", "#dcc99f", 48),
        ("main", "#fff", 27), ("arterial", "#fff0bd", 34),
    ):
        svg.append(f'<path stroke="{color}" stroke-width="{width}" d="' + "\n".join(layers[kind]) + '"/>')
    return "\n".join(svg) + "\n</svg>\n"


def generate(path):
    layers, graph, nodes = defaultdict(list), defaultdict(list), {}
    for tags, coords, ids in ways(path):
        road = tags.get("highway", "").removesuffix("_link")
        if road in ROADS:
            connect(tags, ids, coords, graph)
            nodes.update(coords)
        kind = layer(tags, road)
        if not kind:
            continue
        geometry = LineString([coords[i] for i in ids]).simplify(6)
        if kind in ("blocks", "water", "green", "fort"):
            if geometry.is_closed and geometry.envelope.area > 3500 and geometry.intersects(EXTENT):
                layers[kind].append(svg_path(geometry))
        else:
            clipped = geometry.intersection(EXTENT)
            for segment in getattr(clipped, "geoms", [clipped]):
                if segment.geom_type == "LineString" and segment.length > 4:
                    layers[kind].append(svg_path(segment))

    origin, stops = routes(graph, nodes)
    (WEB / "delhi.svg").write_text(basemap(layers), encoding="utf-8")
    data = "// Generated by scripts/delhi.py. Road geometry © OpenStreetMap contributors, ODbL 1.0.\n"
    data += "export const origin = " + json.dumps(origin) + " as const;\n"
    data += "export const stops = " + json.dumps(stops, indent=2) + " as const;\n"
    (WEB / "delhi.ts").write_text(data, encoding="utf-8")


if __name__ == "__main__":
    generate(sys.argv[1])
