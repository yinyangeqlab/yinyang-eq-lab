// Renders one half of the site's mountains as real terrain: a snowy range that wraps around the water, small and far away
// beside the yin-yang and tall and near at the sides, with bare rock on its lower half. It is wider than any page needs, so
// a wider window sees more of it.
// Heights and distances are in units of the picture's scale.
// Usage: terrain A|B out-prefix. scripts/generate-mountains.mjs builds and runs it, and packs the pictures.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define WX 4.4f
#define WZ 2.6f
static float G = 100;  // cells per unit while it erodes; finer at every pass
static int NX, NZ;
#ifndef F
#define F 1200  // cells per unit for the finished surface
#endif
#define FX ((int)(WX * F))
#define FZ ((int)(WZ * F))
#ifndef SS
#define SS 2
#endif
#define PX (F / SS)  // picture pixels per unit
#define TOP 1.14f    // units above the waterline
#define LOW .36f     // and below it
#define TILT .20f
#define SHORE 1.75f  // depth of the far waterline
typedef float f;
static f clampf(f v, f a, f b) { return v < a ? a : v > b ? b : v; }
static f mixf(f a, f b, f t) { return a + (b - a) * t; }
static f sst(f a, f b, f x) {
  f t = clampf((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
static unsigned h2(int x, int y, int s) {
  unsigned h = (unsigned)x * 374761393u + (unsigned)y * 668265263u + (unsigned)s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static f grad(int ix, int iy, f fx, f fy, int s) {
  unsigned h = h2(ix, iy, s);
  f a = (h & 0xffff) / 65536.f * 6.2831853f;
  return cosf(a) * fx + sinf(a) * fy;
}
static f noise(f x, f y, int s) {
  int ix = floorf(x), iy = floorf(y);
  f fx = x - ix, fy = y - iy, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return 1.5f * mixf(mixf(grad(ix, iy, fx, fy, s), grad(ix + 1, iy, fx - 1, fy, s), u),
                     mixf(grad(ix, iy + 1, fx, fy - 1, s), grad(ix + 1, iy + 1, fx - 1, fy - 1, s), u), v);
}
static f fbm(f x, f y, int o, int s) {
  f a = .5f, r = 0;
  for (int i = 0; i < o; i++) {
    r += a * noise(x, y, s + i);
    f t = x * 1.62f - y * 1.18f;
    y = x * 1.18f + y * 1.62f;
    x = t;
    a *= .5f;
  }
  return r;
}
static f ridged(f x, f y, int o, int s) {
  f a = .5f, r = 0, w = 1;
  for (int i = 0; i < o; i++) {
    f n = 1 - fabsf(noise(x, y, s + i)) * 1.35f;
    n = clampf(n, 0, 1);
    n *= n * w;
    r += a * n;
    w = clampf(n * 1.9f, 0, 1);
    f t = x * 1.62f - y * 1.18f;
    y = x * 1.18f + y * 1.62f;
    x = t;
    a *= .5f;
  }
  return r;
}
// Which way a chip of rock faces: one value for each cell of an uneven mosaic.
static f chip(f x, f y, int s) {
  int cx = floorf(x), cy = floorf(y);
  f best = 9;
  unsigned at = 0;
  for (int b = -1; b < 2; b++)
    for (int a = -1; a < 2; a++) {
      unsigned q = h2(cx + a, cy + b, s);
      f px = cx + a + (q & 1023) / 1023.f - x, py = cy + b + ((q >> 10) & 1023) / 1023.f - y, e = px * px + py * py;
      if (e < best) {
        best = e;
        at = q;
      }
    }
  return ((at >> 20) & 1023) / 1023.f - .5f;
}
static f *H, *S1;
#define AH(i, j) H[(size_t)(j) * NX + (i)]
static int side;
// The top of the range: summits, saddles and shoulders, by distance from the yin-yang. A smooth curve runs through them.
static const f TOPS[2][17][2] = {{{0, .13f},
                                  {.24f, .155f},
                                  {.42f, .27f},
                                  {.55f, .22f},
                                  {.78f, .44f},
                                  {1.00f, .32f},
                                  {1.36f, .66f},
                                  {1.72f, .47f},
                                  {2.18f, .93f},
                                  {2.62f, .60f},
                                  {2.86f, .70f},
                                  {3.08f, .63f},
                                  {3.54f, 1.00f},
                                  {3.98f, .68f},
                                  {4.20f, .77f},
                                  {4.38f, .72f},
                                  {4.6f, .88f}},
                                 {{0, .13f},
                                  {.26f, .16f},
                                  {.50f, .31f},
                                  {.66f, .235f},
                                  {.96f, .54f},
                                  {1.22f, .39f},
                                  {1.34f, .43f},
                                  {1.46f, .41f},
                                  {1.90f, .84f},
                                  {2.32f, .55f},
                                  {2.56f, .66f},
                                  {2.76f, .60f},
                                  {3.26f, .99f},
                                  {3.76f, .68f},
                                  {4.00f, .79f},
                                  {4.22f, .72f},
                                  {4.6f, .92f}}};
static f grade(int k) {
  const f(*T)[2] = TOPS[side];
  if (k <= 0 || k >= 16) return 0;
  f a = (T[k][1] - T[k - 1][1]) / (T[k][0] - T[k - 1][0]), b = (T[k + 1][1] - T[k][1]) / (T[k + 1][0] - T[k][0]);
  return a * b <= 0 ? 0 : 2 * a * b / (a + b);
}
static f curve(f d) {
  const f(*T)[2] = TOPS[side];
  d = clampf(d, 0, 4.59f);
  int k = 0;
  while (k < 15 && d > T[k + 1][0]) k++;
  f w = T[k + 1][0] - T[k][0], s = (d - T[k][0]) / w, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * T[k][1] + (s3 - 2 * s2 + s) * w * grade(k) + (3 * s2 - 2 * s3) * T[k + 1][1] +
         (s3 - s2) * w * grade(k + 1);
}
// Each summit comes to a point: the curve flows into it and steepens just before the top.
static f crest(f d) {
  const f(*T)[2] = TOPS[side];
  f v = curve(d);
  for (int k = 1; k < 16; k++)
    if (T[k][1] > T[k - 1][1] && T[k][1] > T[k + 1][1]) {
      f u = (d - T[k][0]) / (.10f + .16f * T[k][1]), s = sqrtf(u * u + .006f);
      if (s < 1) v += (.018f + .085f * T[k][1]) * (1 - s) * (1 - s);
    }
  return v;
}
// The range wraps around the water: beside the yin-yang it is far away, and it comes closer all the way to the sides.
// Things there are larger, so "size" is how large and "across" counts evenly sized shapes along the range.
static f size(f d) { return clampf(.36f + .40f * d, .36f, 1.35f); }
static f across(f d) { return d < 2.475f ? 2.5f * logf(1 + d / .9f) : 2.5f * logf(3.75f) + (d - 2.475f) / 1.35f; }
static f shoref(f x) {
  f d = WX - x, v = 1.74f - .64f * d;
  v = v > .34f ? v : .10f + .24f * expf((v - .34f) / .24f);
  return v + .05f * noise(across(d) * 2.6f, side * 7.f, 53) * sst(.1f, .6f, d) * size(d);
}
static f backs(f x) {
  f d = WX - x, v = 1.74f - .64f * d;
  v = v > .34f ? v : .10f + .24f * expf((v - .34f) / .24f);
  return v + mixf(.46f, 1.08f, sst(0, 2.3f, d)) + .05f * noise(d * 1.5f, 2, 51);
}
static f join(f a, f b, f k) {
  f m = fmaxf(k - fabsf(a - b), 0) / k;
  return fmaxf(a, b) + m * m * k * .25f;
}
// A ridge at every whole number: a clear edge along its top and a round valley between two of them.
static f rib(f q) {
  f s = sinf(q * 3.14159265f);
  return 1 - sqrtf(s * s + .018f) / 1.009f;
}
// Counts mountains: a whole number below every summit, a half in every saddle.
static f massif(f d) {
  const f(*T)[2] = TOPS[side];
  f lastd = -.2f, last = .5f;
  int n = 0;
  for (int k = 1; k < 16; k++) {
    int s = T[k][1] > T[k - 1][1] && T[k][1] >= T[k + 1][1], v = T[k][1] < T[k - 1][1] && T[k][1] <= T[k + 1][1];
    if (!s && !v) continue;
    f q = s ? ++n : n + .5f;
    if (d < T[k][0]) return mixf(last, q, clampf((d - lastd) / (T[k][0] - lastd), 0, 1));
    lastd = T[k][0];
    last = q;
  }
  return last + (d - lastd) * 1.4f;
}
// Height of the land; which ridge it belongs to ("way", so snow can follow it down), how far up it is, and how much it stands out.
static f land(f x, f z, f* way, f* up, f* out) {
  f d = WX - x, zc = backs(x), zs = shoref(x), t = (z - zs) / (zc - zs);
  int sd = side * 100;
  f r = clampf(t, -1, 1), lower = sst(1.02f, .62f, t);
  // Every ridge winds from side to side on its way down, like a road in a canyon, and the ridges spread out below a summit.
  f sc = size(d), A = across(d);
  f D = d + lower * sc *
                (.075f * sinf(r * 8.6f + A * 1.9f + side * 2.1f) + .028f * sinf(r * 19.f + A * 4.f + 1.f) +
                 .085f * noise(A * 1.6f, r * 2.4f, 410 + sd) + .40f * (1 - r));
  f top = crest(mixf(d, D, .80f)) - (zc - SHORE) * TILT, h;
  // Each mountain is a full body. A main ridge runs from its summit out towards the viewer, with a face on either side of it
  // and a deep valley before the next one.
  f M = massif(D) + .10f * noise(A * 1.9f, r * 2.8f, 430 + sd) * lower, u = M - floorf(M + .5f), near = fabsf(u);
  int own = floorf(M + .5f);
  f front = rib(M), pull = noise(own * 3.7f + .4f, 2.5f, 452 + sd);
  f ridge = .94f * powf(fmaxf(r, 0), .80f + .22f * pull) + .06f * r +
            .075f * sinf(r * 9.4f + own * 2.4f) * sst(1.f, .75f, r) * sst(0, .3f, r),
    floor_ = .26f * r + .74f * r * r * r;
  if (t <= 1)
    h = t < 0 ? t * .30f * (zc - zs) : top * mixf(floor_, ridge, mixf(.5f, front, sst(1.02f, .72f, t)) * .96f + .04f);
  else
    h = top * (1 - sst(0, 1, (z - zc) / (.26f + top * .55f))) - .02f;
  // Side ridges branch off the main one and drop towards the valleys, some larger than others; fine gullies run between them.
  f q2 = r * 4.3f + near * 4.4f + own * .37f + (u > 0 ? .45f : 0) + .80f * noise(A * 2.4f, r * 3.2f, 440 + sd),
    q3 = across(D) * 15.f - 2.6f * r + 1.3f * noise(A * 4.6f, r * 6.f, 445 + sd);
  f b = rib(q2), grow = sst(1.02f, .80f, t) * sst(.02f, .30f, t) * (.62f + .38f * sst(.20f, .55f, top)) * sst(.26f, .50f, d),
    hump = .8f + .7f * noise(floorf(q2 + .5f) * 2.3f + own * 5.1f, u > 0 ? 1.5f : 7.5f, 450 + sd);
  h += top * grow * ((.31f * b * hump - .115f) * sst(.03f, .17f, near) + (.075f * rib(q3) - .031f) * sst(.99f, .76f, t));
  // Rounded snowfields at the foot of the slopes.
  h += sst(-.02f, .10f, t) * sst(.42f, .12f, t) * sc * (.012f + .045f * noise(A * 3.1f, t * 3.f, 461 + sd));
  *out = .30f * front + .30f * b + .40f * rib(q3);
  *up = clampf(h / fmaxf(.10f, top), 0, 1);
  *way = D;
  return h;
}
static void base(void) {
  NX = (int)(WX * G) + 1;
  NZ = (int)(WZ * G) + 1;
  H = malloc(sizeof(f) * NX * NZ);
  int sd = side * 100;
#pragma omp parallel for schedule(dynamic, 16)
  for (int j = 0; j < NZ; j++)
    for (int i = 0; i < NX; i++) {
      f way, out, up, x = (f)i / G, z = (f)j / G, h = land(x, z, &way, &up, &out);
      f k = sst(.02f, .16f, h) * sst(.92f, .45f, up);
      h += k * (.030f * (ridged(x * 3.1f, z * 3.1f, 3, 400 + sd) - .42f) + .006f * fbm(x * 8, z * 8, 3, 405 + sd));
      AH(i, j) = h;
    }
}
static f bil(const f* A, int nx, int nz, f x, f z) {
  x = clampf(x, 0, nx - 1.001f);
  z = clampf(z, 0, nz - 1.001f);
  int i = x, j = z;
  f a = x - i, b = z - j;
  const f* p = A + (size_t)j * nx + i;
  return mixf(mixf(p[0], p[1], a), mixf(p[nx], p[nx + 1], a), b);
}
static unsigned long long rs = 88172645463325252ull;
static f rnd(void) {
  rs ^= rs << 13;
  rs ^= rs >> 7;
  rs ^= rs << 17;
  return (rs >> 40) / 16777216.f;
}
// Rain: each drop runs downhill, picks up rock where it is fast and leaves it where it slows.
static void erode(int drops, f bite) {
  enum { R = 3 };
  static f W[(2 * R + 1) * (2 * R + 1)];
  f sum = 0;
  for (int b = -R; b <= R; b++)
    for (int a = -R; a <= R; a++) {
      f w = fmaxf(0, R - sqrtf(a * a + b * b));
      W[(b + R) * (2 * R + 1) + a + R] = w;
      sum += w;
    }
  for (int i = 0; i < (2 * R + 1) * (2 * R + 1); i++) W[i] /= sum;
  const f SC = G;  // heights in cells
  const int LIFE = NX / 5 > 140 ? 140 : NX / 5;
  for (int n = 0; n < drops; n++) {
    f x = R + 1 + rnd() * (NX - 2 * R - 4), z = R + 1 + rnd() * (NZ - 2 * R - 4), dx = 0, dz = 0, v = 1, water = 1, sed = 0;
    for (int k = 0; k < LIFE; k++) {
      int i = x, j = z;
      f a = x - i, b = z - j;
      f h00 = AH(i, j), h10 = AH(i + 1, j), h01 = AH(i, j + 1), h11 = AH(i + 1, j + 1);
      f gx = ((h10 - h00) * (1 - b) + (h11 - h01) * b) * SC, gz = ((h01 - h00) * (1 - a) + (h11 - h10) * a) * SC,
        h = mixf(mixf(h00, h10, a), mixf(h01, h11, a), b);
      if (h < -.03f) break;
      dx = dx * .16f - gx * .84f;
      dz = dz * .16f - gz * .84f;
      f len = hypotf(dx, dz);
      if (len < 1e-6f) break;
      dx /= len;
      dz /= len;
      f nx = x + dx, nz = z + dz;
      if (nx < R + 1 || nz < R + 1 || nx > NX - R - 3 || nz > NZ - R - 3) break;
      f dh = (bil(H, NX, NZ, nx, nz) - h) * SC, cap = fmaxf(-dh, .01f) * v * water * bite;
      if (sed > cap || dh > 0) {
        f d = (dh > 0 ? fminf(dh, sed) : (sed - cap) * .22f);
        sed -= d;
        d /= SC;
        AH(i, j) += d * (1 - a) * (1 - b);
        AH(i + 1, j) += d * a * (1 - b);
        AH(i, j + 1) += d * (1 - a) * b;
        AH(i + 1, j + 1) += d * a * b;
      } else {
        f d = fminf((cap - sed) * .26f, -dh);
        for (int q = -R; q <= R; q++)
          for (int p = -R; p <= R; p++) AH(i + p, j + q) -= d * W[(q + R) * (2 * R + 1) + p + R] / SC;
        sed += d;
      }
      v = sqrtf(fmaxf(0, v * v - dh * 4 * .12f));
      if (v > 4) v = 4;
      water *= .985f;
      x = nx;
      z = nz;
    }
  }
}
// Loose rock slides until no slope is steeper than it can hold.
static void slide(int rounds, f hold) {
  f lim = hold / G;
  for (int r = 0; r < rounds; r++)
    for (int j = 1; j < NZ - 1; j++)
      for (int i = 1; i < NX - 1; i++) {
        f h = AH(i, j);
        static const int D[4][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
        f most = lim;
        int at = -1;
        for (int k = 0; k < 4; k++) {
          f d = h - AH(i + D[k][0], j + D[k][1]);
          if (d > most) {
            most = d;
            at = k;
          }
        }
        if (at >= 0) {
          f m = (most - lim) * .25f;
          AH(i, j) -= m;
          AH(i + D[at][0], j + D[at][1]) += m;
        }
      }
}
static f cub(f a, f b, f c, f d, f t) {
  return b + .5f * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
static f bic(f x, f z) {
  int i = clampf(floorf(x), 1, NX - 3), j = clampf(floorf(z), 1, NZ - 3);
  f a = x - i, b = z - j, r[4];
  for (int k = 0; k < 4; k++) r[k] = cub(AH(i - 1, j - 1 + k), AH(i, j - 1 + k), AH(i + 1, j - 1 + k), AH(i + 2, j - 1 + k), a);
  return cub(r[0], r[1], r[2], r[3], b);
}
// A finer grid, with smaller shapes added where there is land.
static void finer(f g, f amount, f freq, int s) {
  int nx = (int)(WX * g) + 1, nz = (int)(WZ * g) + 1;
  f* N = malloc(sizeof(f) * nx * nz);
#pragma omp parallel for
  for (int j = 0; j < nz; j++)
    for (int i = 0; i < nx; i++) {
      f x = i / g, z = j / g, h = bic(x * G, z * G);
      N[(size_t)j * nx + i] =
          h + sst(.0f, .30f, h) * amount *
                  (.6f * fbm(x * freq, z * freq, 3, s) + .9f * (ridged(x * freq * .8f, z * freq * .8f, 3, s + 9) - .42f));
    }
  free(H);
  H = N;
  NX = nx;
  NZ = nz;
  G = g;
}
// Averages every place with its neighbours, a few times.
static void even(int rounds) {
  f* N = malloc(sizeof(f) * NX * NZ);
  for (int r = 0; r < rounds; r++) {
#pragma omp parallel for
    for (int j = 0; j < NZ; j++)
      for (int i = 0; i < NX; i++) {
        f s = 0;
        int n = 0;
        for (int b = -1; b < 2; b++)
          for (int a = -1; a < 2; a++) {
            int x = i + a, z = j + b;
            if (x < 0 || z < 0 || x >= NX || z >= NZ) continue;
            int w = (2 - abs(a)) * (2 - abs(b));
            s += w * AH(x, z);
            n += w;
          }
        N[(size_t)j * NX + i] = s / n;
      }
    f* o = H;
    H = N;
    N = o;
  }
  free(N);
}
// The top of the range stays one smooth line: whatever the rain did up there is evened out.
static void crown(void) {
  size_t N = (size_t)NX * NZ;
  f* was = malloc(sizeof(f) * N);
  memcpy(was, H, sizeof(f) * N);
  even((int)(G * G / 2400) + 3);
#pragma omp parallel for
  for (int j = 0; j < NZ; j++)
    for (int i = 0; i < NX; i++) {
      f x = i / G, z = j / G, zc = backs(x), zs = shoref(x), t = (z - zs) / (zc - zs), k = sst(.86f, .97f, t);
      size_t at = (size_t)j * NX + i;
      H[at] = mixf(was[at], H[at], k);
    }
  free(was);
}
static void put(const char* prefix, const char* name, const f* v, int w, int h) {
  char path[512];
  snprintf(path, 512, "%s-%s.pgm", prefix, name);
  FILE* o = fopen(path, "wb");
  fprintf(o, "P5\n%d %d\n255\n", w, h);
  for (int i = 0; i < w * h; i++) fputc((int)(clampf(v[i], 0, 1) * 255 + .5f), o);
  fclose(o);
}
int main(int c, char** v) {
  side = v[1][0] == 'B';
  base();
  // Only a little rain, early on: enough for soft gullies, not enough to break the shapes up. Then the ground is evened out.
  erode(60000, 1.6f);
  slide(6, 1.9f);
  crown();
  even(1);
  finer(200, .0050f, 7, 500 + side * 100);
  erode(50000, .9f);
  slide(3, 2.1f);
  crown();
  even(1);
  finer(400, .0022f, 17, 520 + side * 100);
  crown();
  even(1);
  size_t N = (size_t)FX * FZ;
  S1 = malloc(sizeof(f) * N);
  f* tree = calloc(N, sizeof(f));
  f *key = malloc(sizeof(f) * N), *amb = malloc(sizeof(f) * N);
  int sd = side * 100;
#pragma omp parallel for schedule(dynamic, 32)
  for (int j = 0; j < FZ; j++)
    for (int i = 0; i < FX; i++) {
      f x = (f)i / F, z = (f)j / F, h = bic(x * G, z * G), sea = z - shoref(x);
      if (sea < 0) h += sea * .55f;
      f e = .012f * G, gx = (bic(x * G + e, z * G) - bic(x * G - e, z * G)) / .024f,
        gz = (bic(x * G, z * G + e) - bic(x * G, z * G - e)) / .024f, ny = 1 / sqrtf(1 + gx * gx + gz * gz);
      // Bare rock is broken up; where snow lies the ground is smooth.
      f way, up, out;
      land(x, z, &way, &up, &out);
      f d = WX - x, sc = size(d), A = across(d), V = (z - 1.f) / sc;
      f bare = fmaxf(sst(.60f, .42f, up + .10f * fbm(A * 7, V * 7, 3, 705 + sd)), 1 - sst(.40f, .56f, ny)), k = sst(0, .06f, h);
      h += k * sc * (.03f + .97f * bare) *
           (.0165f * (ridged(A * 8.5f, V * 8.5f, 5, 700 + sd) - .42f) +
            .0058f * (ridged(A * 27.f, V * 27.f, 4, 712 + sd) - .42f) + .0007f * fbm(x * 100, z * 100, 2, 720 + sd));
      // No ponds behind the shore.
      h = fmaxf(h, .016f * sst(.010f, .050f, sea) - (sea < .010f ? 9.f : 0));
      // Conifers below the snow line, thinning out with height and on steep ground.
      f wood = sst(.016f, .030f, h) * sst(.20f * sc, .08f * sc, h + .05f * sc * noise(A * 5, V * 5, 900 + sd)) *
               sst(.50f, .62f, ny) * sst(.13f, .30f, fbm(A * 3.2f, V * 3.2f, 3, 910 + sd));
      if (wood > .05f) {
        f best = 0;
        static const f from[4] = {0, .8f, 1.9f, 9}, tall[3] = {.62f, 1.f, 1.5f};
        for (int l = 0; l < 3; l++) {
          if (d < from[l] - .05f || d > from[l + 1] + .05f) continue;
          f cell = .0108f * tall[l];
          int cx = floorf(x / cell), cz = floorf(z / cell);
          for (int b = -1; b <= 1; b++)
            for (int a = -1; a <= 1; a++) {
              unsigned q = h2(cx + a, cz + b, 930 + sd + l);
              f px = (cx + a + .15f + .7f * (q & 255) / 255.f) * cell,
                pz = (cz + b + .15f + .7f * ((q >> 8) & 255) / 255.f) * cell,
                big = (.55f + .6f * ((q >> 16) & 255) / 255.f) * tall[l];
              if (WX - px < from[l] || WX - px >= from[l + 1] || ((q >> 24) & 255) / 255.f > wood * .55f) continue;
              f e = hypotf(x - px, z - pz) / (.0053f * big);
              if (e < 1) best = fmaxf(best, (1 - e) * .0205f * big);
            }
        }
        if (best > 0) {
          h += best;
          tree[(size_t)j * FX + i] = sst(0, .004f, best);
        }
      }
      S1[(size_t)j * FX + i] = h;
    }
  // Light comes over the water from the yin-yang: from the middle of the page, above, and a little in front.
  f lx = .80f, ly = .50f, lz = -.34f, ll = sqrtf(lx * lx + ly * ly + lz * lz);
  lx /= ll;
  ly /= ll;
  lz /= ll;
#define FH(i, j) S1[(size_t)(j) * FX + (i)]
#pragma omp parallel for schedule(dynamic, 32)
  for (int j = 0; j < FZ; j++)
    for (int i = 0; i < FX; i++) {
      int a = i ? i - 1 : 0, b = i < FX - 1 ? i + 1 : i, p = j ? j - 1 : 0, q = j < FZ - 1 ? j + 1 : j;
      size_t at = (size_t)j * FX + i;
      f x = (f)i / F, z = (f)j / F, h = FH(i, j);
      f gx = (FH(b, j) - FH(a, j)) * F / (b - a), gz = (FH(i, q) - FH(i, p)) * F / (q - p), nl = 1 / sqrtf(1 + gx * gx + gz * gz),
        nx = -gx * nl, ny = nl, nz = -gz * nl;
      // A wider look at the ground: hollows keep their snow, ribs are blown bare.
      int R = 9, ia = i > R ? i - R : 0, ib = i < FX - 1 - R ? i + R : FX - 1, ja = j > R ? j - R : 0,
          jb = j < FZ - 1 - R ? j + R : FZ - 1;
      f hollow = (FH(ia, j) + FH(ib, j) + FH(i, ja) + FH(i, jb)) * .25f - h,
        broad =
            1 / sqrtf(1 + powf((FH(ib, j) - FH(ia, j)) * F / (ib - ia), 2) + powf((FH(i, jb) - FH(i, ja)) * F / (jb - ja), 2));
      f patch = fbm(x * 13, z * 13, 4, 800 + sd), line = .004f + .020f * patch;
      // Snow covers the upper half. It ends in tongues that follow the gullies down, and below them the rock is bare.
      f way, up, out;
      land(x, z, &way, &up, &out);
      f A = across(WX - x), D2 = across(way), V = (z - 1.f) / size(WX - x);
      f stroke = noise(D2 * 17.f, up * 1.6f, 820 + sd) * .55f + noise(D2 * 42.f, up * 3.0f, 822 + sd) * .42f +
                 .45f * fbm(A * 24, V * 17, 3, 827 + sd);
      f steep = sst(.64f, .44f, broad * .55f + ny * .45f + 1.6f * clampf(hollow, -.02f, .03f));
      f tongue = noise(D2 * 5.f, up * .8f, 830 + sd) * .55f + noise(D2 * 13.f, up * 1.6f, 831 + sd) * .45f +
                 noise(D2 * 31.f, up * 2.6f, 832 + sd) * .30f;
      f edge = .50f + .17f * tongue + .30f * (out - .40f) + .22f * (.66f - broad) + .07f * fbm(A * 30, V * 22, 3, 833 + sd) -
               3.f * clampf(hollow, -.02f, .03f);
      f s = sst(edge - .045f, edge + .045f, up) * (1 - .80f * steep * sst(.12f, .44f, stroke));
      // Thin snow in the cracks and on the ledges of the rock.
      f dust = sst(.62f, .90f, ny + 1.2f * clampf(hollow, -.02f, .04f)) * sst(.10f, .50f, stroke + .45f * patch) * .46f;
      s = fmaxf(s, dust * sst(.0f, .03f, h));
      f wd = tree[at];
      s = mixf(s, s * .42f + .22f * sst(.45f, .85f, ny), wd);
      f grain = fbm(x * 30, z * 30, 2, 860 + sd);
      f rock = clampf(.165f + .09f * grain + .10f * patch, .04f, .45f);
      rock = mixf(rock, .075f, wd);
      f albedo = mixf(rock, .96f, s);
      f wall = (1 - s) * (1 - wd) * sst(.94f, .70f, ny), hy = h / size(WX - x),
        wa = A * 8.f + .30f * fbm(A * 9, hy * 9, 3, 840 + sd),
        wh = hy * 5.f + wa * .35f + .30f * fbm(A * 9 + 7, hy * 9, 3, 841 + sd);
      f turn = .52f * chip(wa * 1.15f, wh * .75f, 842 + sd) + .40f * chip(wa * 2.9f, wh * 1.9f, 843 + sd) +
               .30f * chip(wa * 7.f, wh * 4.6f, 844 + sd),
        crack = ridged(wa * 1.9f, wh * 1.2f, 4, 846 + sd) - .42f;
      albedo *= 1 + wall * clampf(.55f * turn + .45f * crack, -.45f, .5f);
      f d = nx * lx + ny * ly + nz * lz + wall * .62f * turn, soft = mixf(d, d * .8f + .2f, s * .35f), light = fmaxf(0, soft),
        y = h;
      if (light > 0) {
        f open = 1;
        for (f t = .004f; t < 1.5f; t *= 1.12f) {
          f X = (x + lx * t) * F, Z = (z + lz * t) * F, Y = y + ly * t + .0012f;
          if (X < 0 || Z < 0 || X > FX - 2 || Z > FZ - 2 || Y > 1.15f) break;
          f g = Y - bil(S1, FX, FZ, X, Z);
          open = fminf(open, .5f + g / (t * .055f));
          if (open <= 0) break;
        }
        light *= clampf(open, 0, 1);
      }
      f sky = 0;
      for (int k = 0; k < 10; k++) {
        f an = k * .6283f + .2f, cx = cosf(an), cz = sinf(an), up = 0;
        for (f t = .006f; t < .5f; t *= 1.7f) {
          f X = (x + cx * t) * F, Z = (z + cz * t) * F;
          if (X < 0 || Z < 0 || X > FX - 2 || Z > FZ - 2) break;
          up = fmaxf(up, (bil(S1, FX, FZ, X, Z) - h) / t);
        }
        sky += 1 - up / sqrtf(1 + up * up);
      }
      sky /= 10;
      key[at] = light * albedo;
      amb[at] = sky * (.45f + .55f * ny) * albedo * (1 + wall * .75f * turn);
    }
  // The skyline, for the glow that rises from it: how high the land looks at every place.
  {
    char path[512];
    snprintf(path, 512, "%s-ridges.json", v[2]);
    FILE* o = fopen(path, "wb");
    enum { M = 880 };
    fprintf(o, "[");
    for (int m = 0; m < M; m++) {
      f x = (m + .5f) / M * WX, top = 0;
      for (f z = .05f; z < WZ - .01f; z += .003f) {
        f h = bil(H, NX, NZ, x * G, z * G);
        if (h > .004f) top = fmaxf(top, h + (z - SHORE) * TILT);
      }
      fprintf(o, "%s%.4f", m ? "," : "", top);
    }
    fprintf(o, "]");
    fclose(o);
  }
  // Seen from just above the water, near to far.
  int PW = FX / SS, rows = (int)((TOP + LOW) * F), PH = rows / SS;
  size_t P = (size_t)PW * PH;
  f* out[4];
  for (int k = 0; k < 4; k++) out[k] = calloc(P, sizeof(f));
  f* zb = malloc(sizeof(f) * FX * rows);
  for (size_t i = 0; i < (size_t)FX * rows; i++) zb[i] = -1;
#pragma omp parallel for schedule(dynamic, 16)
  for (int i = 0; i < FX; i++) {
    f high = -LOW, ph = 0, pz = 0;
    int first = 1;
    for (int j = 0; j < FZ; j++) {
      f h = FH(i, j), z = (f)j / F;
      if (h <= 0) {
        first = 1;
        continue;
      }
      f y = h + (z - SHORE) * TILT;
      if (first) {
        ph = (z - SHORE) * TILT;
        pz = z;
        first = 0;
        if (ph > high) {
          high = ph;
        }
      }
      if (y > high) {
        int r0 = ceilf((high + LOW) * F), r1 = floorf((y + LOW) * F);
        for (int r = r0; r <= r1 && r < rows; r++) {
          f Y = (f)r / F - LOW, t = y > ph ? clampf((Y - ph) / (y - ph), 0, 1) : 1;
          if (Y >= ph || 1) zb[(size_t)(rows - 1 - r) * FX + i] = mixf(pz, z, t);
        }
        high = y;
      }
      ph = y;
      pz = z;
    }
  }
#pragma omp parallel for
  for (int y = 0; y < PH; y++)
    for (int x = 0; x < PW; x++) {
      f s[3] = {0}, n = 0;
      size_t at = (size_t)y * PW + x;
      for (int b = 0; b < SS; b++)
        for (int a = 0; a < SS; a++) {
          f z = zb[(size_t)(y * SS + b) * FX + x * SS + a];
          if (z < 0) continue;
          f X = x * SS + a, Z = z * F;
          n++;
          s[0] += bil(key, FX, FZ, X, Z);
          s[1] += bil(amb, FX, FZ, X, Z);
          s[2] += z / WZ;
        }
      if (n) {
        for (int k = 0; k < 3; k++) out[k][at] = s[k] / n;
        out[3][at] = n / (SS * SS);
      }
    }
  // The same land mirrored in still water: a ray that leaves the surface climbs as slowly as it came down.
  {
    int RR = (int)(1.40f * F), RH = RR / 4, RW = FX / 4;
    f* rb = malloc(sizeof(f) * FX * RR);
    for (size_t i = 0; i < (size_t)FX * RR; i++) rb[i] = -1;
#pragma omp parallel for schedule(dynamic, 16)
    for (int i = 0; i < FX; i++) {
      f low = 9, ph = 0, pz = 0;
      int first = 1;
      for (int j = 0; j < FZ; j++) {
        f h = FH(i, j), z = (f)j / F;
        if (h <= 0) {
          first = 1;
          continue;
        }
        f y = -h + (z - SHORE) * TILT;
        if (first) {
          ph = (z - SHORE) * TILT;
          pz = z;
          first = 0;
          if (ph < low) low = ph;
        }
        if (y < low) {
          int r0 = ceilf(-low * F), r1 = floorf(-y * F);
          for (int r = r0 < 0 ? 0 : r0; r <= r1 && r < RR; r++) {
            f Y = -(f)r / F;
            rb[(size_t)r * FX + i] = mixf(pz, z, y < ph ? clampf((ph - Y) / (ph - y), 0, 1) : 1);
          }
          low = y;
        }
        ph = y;
        pz = z;
      }
    }
    f* m[4];
    for (int k = 0; k < 4; k++) m[k] = calloc((size_t)RW * RH, sizeof(f));
    for (int y = 0; y < RH; y++)
      for (int x = 0; x < RW; x++) {
        f s[3] = {0}, n = 0;
        for (int b = 0; b < 4; b++)
          for (int a = 0; a < 4; a++) {
            f z = rb[(size_t)(y * 4 + b) * FX + x * 4 + a];
            if (z < 0) continue;
            n++;
            s[0] += bil(key, FX, FZ, x * 4 + a, z * F);
            s[1] += bil(amb, FX, FZ, x * 4 + a, z * F);
            s[2] += z / WZ;
          }
        if (n) {
          for (int k = 0; k < 3; k++) m[k][(size_t)y * RW + x] = s[k] / n;
          m[3][(size_t)y * RW + x] = n / 16;
        }
      }
    static const char* NR[4] = {"rkey", "rsky", "rdepth", "ralpha"};
    for (int k = 0; k < 4; k++) put(v[2], NR[k], m[k], RW, RH);
  }
  static const char* NAMES[4] = {"key", "sky", "depth", "alpha"};
  for (int k = 0; k < 4; k++) put(v[2], NAMES[k], out[k], PW, PH);
  printf("%s %dx%d horizon row %d\n", v[1], PW, PH, (int)(TOP * PX));
  return 0;
}
