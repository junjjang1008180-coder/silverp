import Foundation

// Synthetic 111m north, then 89m east, produced by the web encoder.
let walk = Walk("wKWODMDUwwMAyAHIAQA")!
precondition(walk.points.count == 3 && (198...202).contains(walk.length))
let start = Point(x: 127, y: 37)
precondition(walk.cue(at: start, accuracy: 5)?.kind == .right)
precondition(walk.cue(at: start, accuracy: 60) == nil)
precondition(walk.cue(at: Point(x:127.002, y:37), accuracy: 8)?.kind == .off)
precondition(walk.cue(at: walk.points.last!, accuracy: 5)?.kind == .arrived)
precondition(Walk("not-a-route") == nil && Walk("!!!!") == nil)
print("경로 복원 · 방향 · 오차 · 이탈 · 도착 확인 완료")
