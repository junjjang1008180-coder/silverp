export type Point = [number, number];
export type Line = { type: "LineString"; coordinates: Point[] };
export type Color = "GREEN" | "YELLOW" | "RED" | "GRAY";
export type Detour = 0 | 3 | 5 | 10;
export type Rating = 1 | 2 | 3 | 4 | 5;
type Question =
  | "avoid_dark"
  | "prefer_light"
  | "avoid_mixed"
  | "prefer_sidewalk"
  | "avoid_crossing"
  | "avoid_damage";
export type Survey = Partial<Record<Question, Rating | null>> & {
  max_detour_minutes?: Detour;
};
export type Preference = {
  answers: Record<Question, Rating | null>;
  weights: Record<"light" | "sidewalk" | "traffic" | "report", number>;
  max_detour_minutes: Detour;
  origin: "default" | "survey" | "feedback";
  model_used: false;
  version?: number;
};
export type InputRoute = {
  route_id: string;
  geometry: Line;
  distance_m: number;
  duration_minutes: number;
};
export type AnalyzeRequest = Pick<InputRoute, "route_id" | "geometry"> & {
  is_sample: boolean;
  at?: string;
};
export type RecommendRequest = {
  routes: InputRoute[];
  is_sample: boolean;
  at?: string;
  survey?: Survey;
  max_detour_minutes?: Detour;
  save_for_30_days?: boolean;
};
type Factor = "light" | "sidewalk" | "accident" | "report";
export interface Segment {
  segment_id: string;
  geometry: Line;
  center: Point;
  length_m: number;
  risk_score: number | null;
  color: Color;
  reason: string;
  blocked: boolean;
  coverage: number;
  factors: Record<Factor, number | null>;
  data_coverage: Record<Factor, boolean>;
  sidewalk_status: "unknown" | "mixed" | "separated";
  streetlight_count: number | null;
  nearest_light_distance_m: number | null;
  accident_risk_count: number | null;
  verified_report_count: number | null;
}
export interface Analysis {
  route_id: string;
  distance_m: number;
  segments: Segment[];
  risk_score: number | null;
  color: Color;
  analyzed_m: number;
  unanalyzed_m: number;
  high_risk_count: number;
  high_risk_m: number;
  low_light_m: number;
  blocked: boolean;
  coverage: number;
}
export interface Route extends Analysis {
  duration_minutes: number;
  extra_minutes: number | null;
  candidate_number: number;
  major_hazard: boolean;
  excluded_reason: string | null;
  suitability: number | null;
}
export interface Recommendation {
  is_sample: boolean;
  at: string;
  preference_origin: Preference["origin"];
  max_detour_minutes: Detour;
  model_used: boolean;
  model_version: string | null;
  model_weight: number;
  reason: string;
  method: "survey" | "survey_and_choice" | "only_eligible" | "none";
  routes: Route[];
  recommendations: Record<
    "FASTEST" | "LOWEST_RISK" | "PERSONALIZED",
    string | null
  >;
  event_id?: string;
  expires_at?: string;
}
export type Reason =
  | "TOO_DARK"
  | "NO_SIDEWALK"
  | "HEAVY_TRAFFIC"
  | "DANGEROUS_CROSSING"
  | "ROAD_DAMAGE"
  | "CONSTRUCTION"
  | "OTHER";
export type Feedback = {
  event_id: string;
  satisfaction: Rating;
  reason?: Reason | null;
  segment_seq?: number | null;
};
export type Change = {
  event_id: string;
  before: number[];
  after: number[];
  reason: Reason | null;
};
export type History = {
  changes: (Change &
    Feedback & {
      created_at: string;
      chosen_candidate: number;
      is_sample: boolean;
    })[];
};
export type Notice = {
  segment_id: string;
  type:
    | "CLOSED"
    | "UNKNOWN"
    | "DARK"
    | "SIDEWALK"
    | "TRAFFIC"
    | "REPORT"
    | "CAUTION";
  coordinates: Point;
  level: "STOP" | "INFO" | "WARNING" | "CAUTION";
  message: string;
};
