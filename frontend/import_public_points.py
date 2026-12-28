"""python3 frontend/import_public_points.py CCTV.csv wifi.csv"""
import collections
import csv
import json
import sys
from pathlib import Path

def extract(source, field):
    labels = []
    points = collections.defaultdict(int)
    rejected = 0
    with open(source, encoding='utf-8-sig', newline='') as file:
        for row in csv.DictReader(file):
            try:
                x, y = float(row['WGS84경도']), float(row['WGS84위도'])
                if not (124 < x < 132 and 33 < y < 38.7):
                    raise ValueError()
            except (ValueError, TypeError):
                rejected += 1
                continue
            label = row[field].strip() or '미분류'
            if label not in labels:
                labels.append(label)
            points[round(x*1000000),round(y*1000000)] |= 1 << labels.index(label)
    assert len(labels) <= 30
    cells = collections.defaultdict(list)
    for (x,y), mask in sorted(points.items()):
        key = (x//10000)*10000 + y//10000
        cells[key].extend([x%10000,y%10000,mask])
    print(field, '지점',len(points),'좌표 제외',rejected)
    return dict(labels=labels,cells=cells)

if __name__ == '__main__':
    data = dict(cctv=extract(sys.argv[1],'설치목적구분'),wifi=extract(sys.argv[2],'설치시설구분명'))
    Path(__file__).with_name('public').joinpath('public-points.json').write_text(
        json.dumps(data, ensure_ascii=False,separators=(',',':')), encoding='utf-8')
