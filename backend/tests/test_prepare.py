import json
import pandas as pd
import pytest
from shapely.geometry import box
from app.spatial.prepare import prepare


def process(path,crs='EPSG:4326'):
    return prepare(path,path.parent,source='fixture',source_date='2026-01-01',category='light',
                   crs=crs,boundary=box(126,36,128,38),sample=True)


@pytest.mark.parametrize('fmt',['csv','xlsx','json'])
def test_table(tmp_path,fmt):
    path=tmp_path/('test.'+fmt)
    data=[dict(id=k,longitude=x,latitude=37) for k,x in [('가',127),('나',127),('나',127),('다',''),('라',129),('마',500)]]
    if fmt=='csv':
        pd.DataFrame(data).to_csv(path,index=False,encoding='cp949')
    elif fmt=='xlsx':
        pd.DataFrame(data).to_excel(path,index=False)
    else:
        path.write_text(json.dumps(data,ensure_ascii=False))
    assert process(path,None)['accepted']==0
    assert process(path)['reasons']=={'missing':1,'duplicate_key':2,'outside_region':1,'out_of_range':1}
    out,=tmp_path.rglob('features.geojson')
    first=out.read_bytes()
    assert process(path)['accepted']==1 and first==out.read_bytes()
    assert json.loads(first)['features'][0]['properties']['is_sample']


def test_shape_preserved(tmp_path):
    path=tmp_path/'test.geojson'
    a,b,c=[14137575,4439106],[14137595,4439106],[14137595,4439126]
    shapes=[('Point',a),('LineString',[a,b,c]),('Polygon',[[a,b,c,a]])]
    path.write_text(json.dumps(dict(type='FeatureCollection',features=[dict(type='Feature',properties={'id':k},geometry=dict(type=k,coordinates=v)) for k,v in shapes])))
    assert process(path,'EPSG:3857')['accepted']==3
    features=json.loads(next(tmp_path.rglob('features.geojson')).read_text())['features']
    assert features[0]['geometry']['coordinates']==pytest.approx([127,37],abs=0.0001)
    assert [f['geometry']['type'] for f in features]==[k for k,v in shapes]
    assert features[1]['properties']['longitude'] is None
