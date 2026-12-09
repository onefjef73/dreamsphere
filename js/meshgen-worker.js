// Builds real 3D meshes for the fractal worlds (coral, mandelbox halls, foam, the nave) from the same
// distance formulas the shader used, with naive surface nets. Each world repeats in space, so one repeat
// cell (or a block of it) is meshed at a few levels of detail and then tiled around you.
// Runs in a worker so the next world is built while you fly through the current one.

const fract = x => x - Math.floor(x);
const hypot3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

// ---- distance fields, ported from shaders.js (static parts; motion is added in the vertex shader) ----
function fieldCoral() {   // gyroid sheet in r-space, period 2π
  return (x, y, z) => Math.abs(Math.sin(x) * Math.cos(y) + Math.sin(y) * Math.cos(z) + Math.sin(z) * Math.cos(x)) - 0.12;
}
function fieldMbox(dnaX, iso) {   // p-space, period 7
  const scale = -1.8 - 0.3 * dnaX;
  return (px, py, pz) => {
    px = ((px + 3.5) % 7 + 7) % 7 - 3.5; py = ((py + 3.5) % 7 + 7) % 7 - 3.5; pz = ((pz + 3.5) % 7 + 7) % 7 - 3.5;
    let x = px, y = py, z = pz, dr = 1;
    for (let i = 0; i < 9; i++) {
      x = Math.min(Math.max(x, -1), 1) * 2 - x; y = Math.min(Math.max(y, -1), 1) * 2 - y; z = Math.min(Math.max(z, -1), 1) * 2 - z;
      const r2 = x * x + y * y + z * z;
      if (r2 < 0.25) { x *= 4; y *= 4; z *= 4; dr *= 4; }
      else if (r2 < 1) { x /= r2; y /= r2; z /= r2; dr /= r2; }
      x = x * scale + px; y = y * scale + py; z = z * scale + pz; dr = dr * Math.abs(scale) + 1;
    }
    return hypot3(x, y, z) / Math.abs(dr) - iso;
  };
}
function fieldApollo(dnaX, iso) {   // p-space, period 2
  const k = 1.18 + 0.12 * dnaX;
  return (x, y, z) => {
    let sc = 1;
    for (let i = 0; i < 7; i++) {
      x = -1 + 2 * fract(0.5 * x + 0.5); y = -1 + 2 * fract(0.5 * y + 0.5); z = -1 + 2 * fract(0.5 * z + 0.5);
      const r2 = x * x + y * y + z * z, f = k / Math.max(r2, 1e-4);
      x *= f; y *= f; z *= f; sc *= f;
    }
    return 0.25 * Math.abs(y) / sc - iso;
  };
}
function fieldKifs(dna, iso) {   // cell space: x,y in [-9,9), z in [-4.5,4.5)
  const ox = 1.6 + dna[0] * 0.35, oy = 2.2 + dna[1] * 0.35, oz = 1.3 + dna[2] * 0.35;
  const a1 = 0.55 + 0.3 * dna[3], c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(0.35), s2 = Math.sin(0.35);
  return (px, py, pz) => {
    px = ((px + 9) % 18 + 18) % 18 - 9; py = ((py + 9) % 18 + 18) % 18 - 9; pz = ((pz % 9) + 9) % 9 - 4.5;
    let x = px, y = py, z = pz, s = 1;
    for (let i = 0; i < 5; i++) {
      x = Math.abs(x) - ox; y = Math.abs(y) - oy; z = Math.abs(z) - oz;
      // GLSL rot(a) = mat2(c,-s,s,c) (column-major): (x,z) -> (c x + s z, -s x + c z)
      let nx = c1 * x + s1 * z, nz = -s1 * x + c1 * z; x = nx; z = nz;
      let ny = c2 * y + s2 * z; nz = -s2 * y + c2 * z; y = ny; z = nz;
      x *= 1.32; y *= 1.32; z *= 1.32; s *= 1.32;
    }
    const d1 = (Math.hypot(x, z) - 0.4) / s;
    const bx = Math.abs(x) - 0.9, by = Math.abs(y) - 0.9, bz = Math.abs(z) - 0.9;
    const d2 = (hypot3(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, Math.max(by, bz)), 0)) / s;
    return Math.min(d1, d2) - iso;
  };
}

// ---- naive surface nets over the box [o, o + n*h) with periodic-safe sampling ----
function surfaceNets(f, ox, oy, oz, nx, ny, nz, h, aoScale) {
  // samples at grid points -1 .. n+1 (one extra ring so border cells get vertices and quads join up across blocks)
  const sx = nx + 3, sy = ny + 3, sz = nz + 3;
  const v = new Float32Array(sx * sy * sz);
  for (let k = 0; k < sz; k++) for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++)
    v[i + sx * (j + sy * k)] = f(ox + (i - 1) * h, oy + (j - 1) * h, oz + (k - 1) * h);
  const at = (i, j, k) => v[(i + 1) + sx * ((j + 1) + sy * (k + 1))];
  // one vertex per cell that straddles the surface (cells -1 .. n)
  const cx = nx + 2, cy = ny + 2, cz = nz + 2;
  const vid = new Int32Array(cx * cy * cz).fill(-1);
  const pos = [], nor = [], ao = [];
  const E = [[0,0,0,1,0,0],[0,1,0,1,1,0],[0,0,1,1,0,1],[0,1,1,1,1,1],[0,0,0,0,1,0],[1,0,0,1,1,0],[0,0,1,0,1,1],[1,0,1,1,1,1],[0,0,0,0,0,1],[1,0,0,1,0,1],[0,1,0,0,1,1],[1,1,0,1,1,1]];
  for (let k = -1; k <= nz; k++) for (let j = -1; j <= ny; j++) for (let i = -1; i <= nx; i++) {
    let px = 0, py = 0, pz = 0, cnt = 0, neg = 0;
    for (let c = 0; c < 8; c++) if (at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    for (const e of E) {
      const a = at(i + e[0], j + e[1], k + e[2]), b = at(i + e[3], j + e[4], k + e[5]);
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b);
      px += e[0] + (e[3] - e[0]) * t; py += e[1] + (e[4] - e[1]) * t; pz += e[2] + (e[5] - e[2]) * t; cnt++;
    }
    const wx = ox + (i + px / cnt) * h, wy = oy + (j + py / cnt) * h, wz = oz + (k + pz / cnt) * h;
    // smooth normal from the field gradient, ambient occlusion from the field along it (as calcAO did)
    const g = h * 0.5;
    let gx = f(wx + g, wy, wz) - f(wx - g, wy, wz), gy = f(wx, wy + g, wz) - f(wx, wy - g, wz), gz = f(wx, wy, wz + g) - f(wx, wy, wz - g);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    let o = 0, s = 1;
    for (let q = 0; q < 4; q++) { const dd = (0.15 + 0.6 * q) * aoScale; o += (dd - Math.max(f(wx + gx * dd, wy + gy * dd, wz + gz * dd), -dd)) / aoScale * s; s *= 0.6; }
    vid[(i + 1) + cx * ((j + 1) + cy * (k + 1))] = pos.length / 3;
    pos.push(wx, wy, wz); nor.push(gx, gy, gz); ao.push(Math.min(1, Math.max(0, 1 - 0.9 * o)));
  }
  const V = (i, j, k) => vid[(i + 1) + cx * ((j + 1) + cy * (k + 1))];
  const idx = [];
  // a quad for every sign-changing grid edge owned by this block (lower end inside [0,n))
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = at(i, j, k) < 0;
    const quad = (b, q0, q1, q2, q3) => {
      if (a === b || q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) return;
      if (a) idx.push(q0, q1, q2, q0, q2, q3); else idx.push(q0, q2, q1, q0, q3, q2);
    };
    quad(at(i + 1, j, k) < 0, V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k));
    quad(at(i, j + 1, k) < 0, V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1));
    quad(at(i, j, k + 1) < 0, V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k));
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), ao: new Float32Array(ao), idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

self.onmessage = e => {
  try { build(e); } catch (err) { self.postMessage({ id: e.data.id, world: e.data.world, lods: null, error: String(err) }); }   // (never leave a world waiting)
};
function build(e) {
  const { id, world, dna, lods, blocks, cell, iso, aoScale } = e.data;
  const f = world === 1 ? fieldCoral() : world === 3 ? fieldMbox(dna[0], 0) : world === 6 ? fieldApollo(dna[0], 0) : fieldKifs(dna, 0);
  const out = [], transfer = [];
  // blocks: the repeat cell split into b x b x b blocks (only the big mandelbox cell needs more than one)
  for (let L = 0; L < lods.length; L++) {
    const h = lods[L], isoL = iso[L];
    const fi = (x, y, z) => f(x, y, z) - isoL;
    // one spacing for all axes that divides the block exactly (cells are cubes or 2:2:1 boxes)
    const n0 = 2 * Math.max(2, Math.round(cell[0] / blocks / h / 2)), hm = cell[0] / blocks / n0;
    const n = [n0, Math.round(cell[1] / blocks / hm), Math.round(cell[2] / blocks / hm)];
    const lod = [];
    for (let bz = 0; bz < blocks; bz++) for (let by = 0; by < blocks; by++) for (let bx = 0; bx < blocks; bx++) {
      const o = [cell[3] + bx * cell[0] / blocks, cell[4] + by * cell[1] / blocks, cell[5] + bz * cell[2] / blocks];
      const m = surfaceNets(fi, o[0], o[1], o[2], n[0], n[1], n[2], hm, aoScale);
      lod.push(m); transfer.push(m.pos.buffer, m.nor.buffer, m.ao.buffer, m.idx.buffer);
    }
    out.push(lod);
  }
  self.postMessage({ id, world, lods: out }, transfer);
}
