// 우주 달리기 트랙: 구불구불한 길(곡선, 언덕), 계단 높은 길, 점프대 틈을 거리(s)로 표현한다.
// s = 출발점부터 길을 따라 잰 거리(m), lat = 길 가운데에서 옆으로 떨어진 거리(m, +는 오른쪽)
export const STEP = 0.5;

export class Track {
  constructor(x = 0, y = 0, z = 0, yaw = 0) {
    this.pts = [{ x, y, z, yaw }];
    this.high = [];  // 계단 높은 길 {lanes, s0, s1, s2, s3, h, steps, endJump}
    this.gaps = [];  // 바닥이 없는 구간 {s0, s1}
  }

  get end() { return (this.pts.length - 1) * STEP; }
  get last() { return this.pts[this.pts.length - 1]; }

  // len 만큼 길을 늘린다. dyaw: 그동안 꺾는 각도(라디안, +는 오른쪽), dy: 높이 변화
  extend(len, dyaw = 0, dy = 0) {
    const n = Math.max(1, Math.round(len / STEP));
    const p0 = this.last, yaw0 = p0.yaw, y0 = p0.y;
    for (let i = 1; i <= n; i++) {
      const k = i / n, sk = k * k * (3 - 2 * k);
      const p = this.last;
      const yaw = yaw0 + dyaw * sk, y = y0 + dy * sk, ym = (p.yaw + yaw) / 2;
      this.pts.push({ x: p.x + Math.sin(ym) * STEP, y, z: p.z - Math.cos(ym) * STEP, yaw });
    }
  }

  at(s) {
    const f = Math.max(0, Math.min(this.pts.length - 1.0001, s / STEP));
    const i = Math.floor(f), t = f - i, a = this.pts[i], b = this.pts[i + 1] || a;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, yaw: a.yaw + (b.yaw - a.yaw) * t };
  }

  // 길 위의 점을 월드 좌표로 (up: 길 높이 위로 얼마나)
  pos(s, lat = 0, up = 0, out = { x: 0, y: 0, z: 0 }) {
    const p = this.at(s);
    out.x = p.x + Math.cos(p.yaw) * lat; out.y = p.y + up; out.z = p.z + Math.sin(p.yaw) * lat;
    return out;
  }

  slope(s) { const a = this.at(s - 1), b = this.at(s + 1); return Math.atan2(b.y - a.y, 2); }

  // 높은 길 때문에 생기는 줄(lane)별 높이
  laneH(s, lane) {
    for (const h of this.high) {
      if (!h.lanes.includes(lane) || s < h.s0 || s > h.s3) continue;
      const n = h.steps;
      if (s < h.s1) return h.h * Math.min(n, Math.floor((s - h.s0) / (h.s1 - h.s0) * n) + 1) / n;
      if (s <= h.s2) return h.h;
      return h.h * (1 - Math.min(n, Math.floor((s - h.s2) / (h.s3 - h.s2) * n) + 1) / n);
    }
    return 0;
  }

  floor(s) { for (const g of this.gaps) if (s > g.s0 && s < g.s1) return false; return true; }

  // 그 자리 그 줄의 바닥 높이 (바닥이 없으면 아주 낮게)
  ground(s, lane) { return this.floor(s) ? this.at(s).y + this.laneH(s, lane) : -1000; }

  nextFloor(s) { for (const g of this.gaps) if (s > g.s0 && s < g.s1) return g.s1 + 1; return s; }
}
