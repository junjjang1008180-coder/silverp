"""온길 실험 기준 v1. 관측 기반 비교 지수이며 범죄·사고 확률이 아니다."""
WEIGHTS = {'light':35, 'sidewalk':30, 'accident':20, 'report':15}
MIN_COVERAGE = .60  # 유효한 자료의 가중치 합이 미달하면 GRAY
YELLOW, RED = 30, 60
# 조명 = 100 × (밀도 부족률 × 0.6 + 최근접 거리/검색반경 × 0.4) × 시간계수
# 50m당 3개를 비교 기준으로 삼고 낮은 0.25배. 실제 조도 측정치는 아니다.
LIGHT_PER_50M = 3
DENSITY_SHARE = .60
DAY_FACTOR = .25
NIGHT_START, NIGHT_END = 18, 6  # 한국 시각, 계절별 일몰은 미반영
SIDEWALK = {'separated':0, 'mixed':85, 'absent':100}
# 사고 지점별 100 × (1 - 거리/반경) × 2^(-경과일/1095) 중 최댓값.
# 검수된 미해결 제보별 심각도 × 2^(-경과일/7) 중 최댓값. 중복 누적 방지.
ACCIDENT_HALF_DAYS = 1095
REPORT_HALF_DAYS = 7
