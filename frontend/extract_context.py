"""uv run --no-project --with osmium --with shapely python frontend/extract_context.py KR.pbf EUP.geojson"""
import collections, json, sys
from pathlib import Path
import osmium as o
import shapely as s

src, boundary = sys.argv[1:]
public = Path(__file__).parent / 'public'
area = s.geometry.shape(json.loads(Path(boundary).read_text())['features'][0]['geometry'])
s.prepare(area)
graph = json.loads((public/'walk.json').read_text())
def key(a,b):
    return '|'.join(sorted(','.join(f'{v:.7f}' for v in p) for p in (a,b)))
edges = {key(graph['nodes'][i],graph['nodes'][j]) for i,j,_ in graph['edges']}
points, tags = [], collections.defaultdict(set)
for n in o.FileProcessor(src,o.osm.NODE).with_filter(o.filter.TagFilter(('shop','convenience'),('amenity','police'),('amenity','fire_station'))):
    x,y = n.location.lon,n.location.lat
    if s.contains_xy(area,x,y) and n.tags.get('access') not in ('private','no'):
        points.append(dict(point=[x,y],kind='convenience' if n.tags.get('shop')=='convenience' else n.tags['amenity'],id=n.id))
for w in o.FileProcessor(src).with_locations().with_filter(o.filter.EntityFilter(o.osm.WAY)).with_filter(o.filter.KeyFilter('highway')):
    t = w.tags
    flags = [k for k,v in [('unlit',t.get('lit')=='no'),('sidewalk',t.get('footway')=='sidewalk'),('crossing',t.get('footway')=='crossing')] if v]
    if not flags: continue
    prev = None
    for n in w.nodes:
        p = (n.lon,n.lat) if n.location.valid() else None
        if prev and p and s.contains_xy(area,*p) and s.contains_xy(area,*prev):
            edge = key(prev,p)
            if edge in edges: tags[edge].update(flags)
        prev = p
data = dict(source='© OpenStreetMap contributors, ODbL 1.0, Geofabrik South Korea',timestamp=o.io.Reader(src).header().get('osmosis_replication_timestamp'),points=points,edges={k:sorted(v) for k,v in tags.items()})
print(len(points),len(edges),collections.Counter(x for v in tags.values() for x in v))
(public/'context.json').write_text(json.dumps(data,ensure_ascii=False))
