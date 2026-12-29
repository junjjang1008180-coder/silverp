"""uv run --no-project --with osmium python frontend/extract_place_labels.py south-korea.osm.pbf"""
import json
import sys
from collections import Counter
from pathlib import Path

import osmium


def extract(source):
    root = Path(__file__).parent
    places = json.loads((root / 'lib/places.json').read_text(encoding='utf8'))
    stations = json.loads((root / 'public/stations.json').read_text(encoding='utf8'))['items']
    names = Counter(row[0] for row in stations)
    existing = {(name, x, y): area for name, x, y, area in stations if names[name] > 1}
    stops, details = {}, []
    tags = osmium.filter.TagFilter(('highway', 'bus_stop'), ('railway', 'station'))
    for node in osmium.FileProcessor(source, osmium.osm.NODE).with_filter(tags):
        t = node.tags
        name = t.get('name:ko') or t.get('name')
        if not name or t.get('access') in ('no', 'private'):
            continue
        x, y = node.location.lon, node.location.lat
        if t.get('highway') == 'bus_stop':
            for label in {name, t.get('name')}:
                if label and places.get(label) == [x, y]:
                    stops[label] = [x, y]
            continue
        if not name.endswith('역'):
            name += '역'
        key = name, x, y
        if key not in existing:
            continue
        operator = t.get('operator:ko') or t.get('operator')
        extra = ' '.join(s for s in (operator if operator != existing[key] else '', t.get('ref')) if s)
        if extra:
            details.append([name, x, y, extra])
    print('정류장', len(stops), '동명 역 구분 정보', len(details))
    result = {'credit': '© OpenStreetMap contributors / Geofabrik South Korea, ODbL 1.0',
              'date': osmium.io.Reader(source).header().get('osmosis_replication_timestamp'),
              'busStops': stops, 'stations': details}
    (root / 'lib/placeLabels.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


if __name__ == '__main__':
    extract(sys.argv[1])
