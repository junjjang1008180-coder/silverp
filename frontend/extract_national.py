"""uv run --no-project --with osmium python frontend/extract_national.py south-korea-latest.osm.pbf"""
import json, sys, collections
from pathlib import Path
import osmium as o

source = sys.argv[1]
items, stations = [], []
for n in o.FileProcessor(source,o.osm.NODE).with_filter(o.filter.TagFilter(('railway','station'),('shop','convenience'),('amenity','police'),('amenity','fire_station'))):
    x,y = n.location.lon,n.location.lat
    if not (124 < x < 132 and 33 < y < 38.7) or n.tags.get('access') in ('private','no'): continue
    name = n.tags.get('name:ko') or n.tags.get('name','')
    if n.tags.get('railway')=='station':
        if name:
            address = ' '.join(n.tags.get('addr:'+field,'') for field in ('city','district','street','housenumber')).strip()
            stations.append([name if name.endswith('역') else name+'역',x,y,address or n.tags.get('operator:ko',n.tags.get('operator',''))])
        continue
    kind = 'store' if n.tags.get('shop')=='convenience' else n.tags['amenity']
    items.append([kind,x,y,name,n.id])
print(collections.Counter(row[0] for row in items),len(stations))
out=Path(__file__).parent/'public'
for key,rows in [('facilities',items),('stations',stations)]:
    if '--stations-only' in sys.argv and key!='stations': continue
    (out/(key+'.json')).write_text(json.dumps({'credit':'© OpenStreetMap contributors / Geofabrik South Korea, ODbL 1.0','date':o.io.Reader(source).header().get('osmosis_replication_timestamp'),'items':rows},ensure_ascii=False,separators=(',',':')))
