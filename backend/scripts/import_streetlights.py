"""uv run --no-project --with shapely python backend/scripts/import_streetlights.py streetlights_baze.csv HangJeongDong_ver20250701.geojson"""
import csv
import json
import sys
from pathlib import Path
from collections import defaultdict
from shapely import make_valid, union_all, get_parts
from shapely.geometry import shape, mapping

root = Path(__file__).resolve().parents[2]
with open(sys.argv[1], encoding='utf-8-sig', newline='') as file:
    source = csv.reader(file)
    assert next(source) == ['region', 'lat', 'lng', 'count']
    rows = [(a.strip(), float(y), float(x), int(n)) for a, y, x, n in source]
assert all(a and 33 <= y <= 38.7 and 124 <= x <= 132 and n > 0 for a, y, x, n in rows)
areas = {a for a, *_ in rows}
geos = defaultdict(list)
for item in json.loads(Path(sys.argv[2]).read_text())['features']:
    p = item['properties']
    name = p['sidonm'] + ' ' + p['sggnm']
    if name in areas:
        geos[name].append(make_valid(shape(item['geometry'])))
assert set(geos) == areas, areas - set(geos)
# SGIS / vuski/admdongkor ver20250701, CC BY 4.0. Dissolve internal boundaries.
polygons = []
for geom in get_parts(union_all([g for parts in geos.values() for g in parts]).simplify(.00001)):
    if geom.geom_type == 'Polygon':
        polygons.append([[[round(x, 7), round(y, 7)] for x, y, *_ in ring] for ring in mapping(geom)['coordinates']])
(root/'frontend/server/streetlight-area.json').write_text(json.dumps(polygons, separators=(',', ':')))
with (root/'schema.sql').open('w', encoding='utf-8') as db:
    db.write('CREATE TABLE IF NOT EXISTS streetlights(region TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, count INTEGER NOT NULL CHECK(count>0));\n')
    # Source line identity survives repeats and preserves separate rows at identical coordinates.
    for start in range(0, len(rows), 800):
        batch = rows[start:start+800]
        values = ["(%d,'%s',%s,%s,%d)" % (i,a.replace("'","''"),y,x,n) for i,(a,y,x,n) in enumerate(batch,start+1)]
        db.write('INSERT OR IGNORE INTO streetlights(rowid,region,lat,lng,count) VALUES '+',\n'.join(values)+';\n')
    db.write('CREATE INDEX IF NOT EXISTS streetlights_cell ON streetlights(CAST(lng*1000 AS INTEGER)*100000+CAST(lat*1000 AS INTEGER));\n')
print(len(rows),sum(r[3] for r in rows),len(areas),len(polygons))
