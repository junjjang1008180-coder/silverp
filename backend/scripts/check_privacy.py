"""연결된 신규 온길 테스트 DB에서만 사용. 가상 행은 모두 롤백한다."""
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[2]
sql = '''begin;
set local search_path=public,extensions;
do $$ begin
  if exists(select from profiles) or exists(select from safety_points where not is_sample) then
    raise exception '빈 테스트 환경에서만 실행하세요.';
  end if;
  assert current_setting('plpgsql.check_asserts')='on';
end $$;
'''
for path in ('backend/data/sample/seed.sql', 'backend/tests/privacy.sql'):
    sql += (root/path).read_text() + '\n'
subprocess.run(['supabase', 'db', 'query', '--linked', sql], cwd=root, check=True)
