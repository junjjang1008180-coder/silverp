"""합성 경로만 전용 DB에 보내고 모든 예시를 롤백한다."""
import asyncio
import json
import subprocess
from pathlib import Path

from app.spatial.segments import analyze_segments, EARTH


class FixtureConnection:
    # 비밀번호 없이 연결된 CLI의 테스트 트랜잭션으로 같은 SQL 인자를 전달한다.
    async def execute(self, sql, args):
        segments, sample, radii=args
        assert sample and len(segments.obj)==3
        parts=json.dumps(segments.obj)
        assert "'" not in parts
        fixture=Path('tests/segments.sql').read_text()
        call=sql.replace('%s',f"'{parts}'::jsonb",1).replace('%s','true',1).replace('%s',f"'{json.dumps(radii.obj)}'::jsonb",1)
        statement=fixture.replace('/*CALL*/',call)
        result=subprocess.run(['supabase','db','query','--linked',statement],cwd=Path(__file__).resolve().parents[2],capture_output=True,text=True)
        if result.returncode:
            raise RuntimeError((result.stderr+result.stdout)[:700])
        self.parts=segments.obj
        return self

    async def fetchone(self):
        # DB 내 ASSERT가 실제 결과를 검사한다. 롤백 후에는 결과를 돌려받지 않는다.
        return (None,)


if __name__=='__main__':
    start=(127,37)
    end=EARTH.fwd(*start,0,130)[:2]
    asyncio.run(analyze_segments(FixtureConnection(),{'type':'LineString','coordinates':[start,end]},'fixture',sample=True))
    print('PASS: database assertions; fixtures rolled back')
