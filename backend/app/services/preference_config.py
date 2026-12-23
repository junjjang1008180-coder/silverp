"""개인화 초기 실험값. 환경 지수 설정과 독립적으로 조정한다."""
DEFAULT = {'light':.35,'sidewalk':.30,'traffic':.20,'report':.15}
SURVEY_SHARE = .75
MIN_WEIGHT = .05
DEFAULT_DETOUR = 3
QUESTIONS = {
    'light': ('avoid_dark','prefer_light'),
    'sidewalk': ('avoid_mixed','prefer_sidewalk'),
    'traffic': ('avoid_crossing',),
    'report': ('avoid_damage',),
}
