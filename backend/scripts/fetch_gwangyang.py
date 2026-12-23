"""공공데이터포털의 공개 파일만 받는다. 전국 표준 자료는 첫 페이지까지만 검토한다."""
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json
import re

root = 'https://www.data.go.kr'
raw = Path('data/raw')
raw.mkdir(parents=True, exist_ok=True)


def get(path, data=None):
    with urlopen(Request(root+path, data=data),timeout=45) as r:
        return r.read()


page = get('/data/15124964/fileData.do').decode()
detail = re.search(r"fn_fileDataDown\('15124964',\s*'([^']+)'",page)
if not detail or '광양시_가로등 현황_20260211' not in page:
    raise ValueError('등록 버전 또는 내려받기 방식 변경. 원문을 확인하세요.')
params = dict(publicDataPk='15124964',publicDataDetailPk=detail[1],atchFileId='',fileDetailSn=1,publicDataTyCode='PR0051')
info = json.loads(get('/tcs/dss/selectFileDataDownload.do',urlencode(params).encode()))
download = urlencode({k:info[k] for k in ('atchFileId','fileDetailSn')})
csv = get('/cmm/cmm/fileDownload.do?'+download)
if '관리번호'.encode('cp949') not in csv.splitlines()[0]:
    raise ValueError('원본 열 또는 인코딩 변경')
(raw/'light.csv').write_bytes(csv)
for pk in ('15025443','15017320'):
    header=json.loads(get(f'/download/columList.json?pk={pk}&ext=JSON'))
    query=dict(publicDataPk=pk,totalCount=header['totalCount'],page=1,perPage=10000,
               **{k:header['tableVO'][k] for k in ('svcTableNm','colNmList')})
    body=get('/download/standard.json?'+urlencode(query,doseq=True))
    if not isinstance(json.loads(body),list):
        raise ValueError('표준데이터 형식 변경')
    (raw/f'{pk}.json').write_bytes(body)
