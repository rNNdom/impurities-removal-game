import * as THREE from 'three';

/**
 * How far away the front of a mesh is from each point, all looking the same way; null where there is nothing.
 * The same as a THREE.Raycaster for each, but it goes through the triangles once instead of once per ray:
 * with the sculptures, which have hundreds of thousands, that was most of what the page took to show them.
 */
export function probe(mesh: THREE.Mesh, from: THREE.Vector3[], direction: THREE.Vector3): (number | null)[] {
  const toMesh = mesh.matrixWorld.clone().invert();
  const d = direction.clone().transformDirection(toMesh);
  // u × v = d: seen from where the rays start, whatever faces them turns clockwise
  const u = new THREE.Vector3(...(Math.abs(d.y) < 0.9 ? [0, 1, 0] : [1, 0, 0]) as [number, number, number]).cross(d).normalize();
  const v = d.clone().cross(u);
  const rays = from.map((p) => {
    const q = p.clone().applyMatrix4(toMesh);
    return { x: q.dot(u), y: q.dot(v), z: q.dot(d), nearest: Infinity };
  });
  const [x0, x1] = [Math.min(...rays.map((r) => r.x)), Math.max(...rays.map((r) => r.x))];
  const [y0, y1] = [Math.min(...rays.map((r) => r.y)), Math.max(...rays.map((r) => r.y))];

  const p = mesh.geometry.getAttribute('position').array;
  const { index } = mesh.geometry;
  const corners = index ? index.array : null;
  const count = corners ? corners.length : p.length / 3;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = corners ? [corners[i] * 3, corners[i + 1] * 3, corners[i + 2] * 3] : [i * 3, i * 3 + 3, i * 3 + 6];
    const ax = p[a] * u.x + p[a + 1] * u.y + p[a + 2] * u.z;
    const bx = p[b] * u.x + p[b + 1] * u.y + p[b + 2] * u.z;
    const cx = p[c] * u.x + p[c + 1] * u.y + p[c + 2] * u.z;
    if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
    const ay = p[a] * v.x + p[a + 1] * v.y + p[a + 2] * v.z;
    const by = p[b] * v.x + p[b + 1] * v.y + p[b + 2] * v.z;
    const cy = p[c] * v.x + p[c + 1] * v.y + p[c + 2] * v.z;
    if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area >= 0) continue; // its back
    for (const ray of rays) {
      const wb = ((ray.x - ax) * (cy - ay) - (ray.y - ay) * (cx - ax)) / area;
      const wc = ((bx - ax) * (ray.y - ay) - (by - ay) * (ray.x - ax)) / area;
      if (wb < 0 || wc < 0 || wb + wc > 1) continue;
      const depth = (at: number) => p[at] * d.x + p[at + 1] * d.y + p[at + 2] * d.z;
      const distance = depth(a) * (1 - wb - wc) + depth(b) * wb + depth(c) * wc - ray.z;
      if (distance >= 0 && distance < ray.nearest) ray.nearest = distance;
    }
  }
  return rays.map((r) => (r.nearest < Infinity ? r.nearest : null));
}
