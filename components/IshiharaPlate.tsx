// app/components/IshiharaPlate.tsx
import React, { useMemo } from "react";
import Svg, { Circle } from "react-native-svg";

// ----- 시드 고정용 RNG (mulberry32) -----
function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t |= 0;
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const randUniform = (rng: () => number, min: number, max: number) =>
  min + rng() * (max - min);

const randInt = (rng: () => number, min: number, max: number) =>
  Math.floor(randUniform(rng, min, max + 1));

// ----- LAB → sRGB 변환 -----
function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const y = (L + 16) / 116;
  const x = a / 500 + y;
  const z = y - b / 200;

  const xyz = [x, y, z].map((v) => {
    const v3 = v * v * v;
    return v3 > 0.008856 ? v3 : (v - 16 / 116) / 7.787;
  });

  let [X, Y, Z] = xyz;
  X *= 95.047;
  Y *= 100.0;
  Z *= 108.883;

  X /= 100;
  Y /= 100;
  Z /= 100;

  let r = X * 3.2406 + Y * -1.5372 + Z * -0.4986;
  let g = X * -0.9689 + Y * 1.8758 + Z * 0.0415;
  let bl = X * 0.0557 + Y * -0.204 + Z * 1.057;

  const gamma = (u: number) =>
    u <= 0.0031308 ? 12.92 * u : 1.055 * Math.pow(u, 1 / 2.4) - 0.055;

  r = gamma(r);
  g = gamma(g);
  bl = gamma(bl);

  const to255 = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)));

  return [to255(r), to255(g), to255(bl)];
}

type Axis = "protan" | "deutan" | "tritan";

interface IshiharaPlateProps {
  number: number; // 0~9 숫자
  axis: Axis;     // "protan" | "deutan" | "tritan"
  deltaE: number; // 난이도(축 방향 색 차이)
  size?: number;  // 렌더링 크기(px)
  seed?: number;  // 패턴 고정용 시드
}

interface CircleInfo {
  x: number;
  y: number;
  r: number;
  color: string;
}

// ----- 간단한 7-seg 숫자 마스크 -----
const DIGIT_SEGMENTS: Record<number, number[]> = {
  0: [0, 1, 2, 4, 5, 6],
  1: [2, 5],
  2: [0, 2, 3, 4, 6],
  3: [0, 2, 3, 5, 6],
  4: [1, 2, 3, 5],
  5: [0, 1, 3, 5, 6],
  6: [0, 1, 3, 4, 5, 6],
  7: [0, 2, 5],
  8: [0, 1, 2, 3, 4, 5, 6],
  9: [0, 1, 2, 3, 5, 6],
};

// segment index:
// 0: top horiz
// 1: upper left vert
// 2: upper right vert
// 3: middle horiz
// 4: lower left vert
// 5: lower right vert
// 6: bottom horiz
function isInDigitMask(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  radius: number,
  digit: number
): boolean {
  if (digit < 0 || digit > 9) return false;

  const nx = (x - centerX) / radius;
  const ny = (y - centerY) / radius;

  const boxHalfWidth = 0.6;
  const boxHalfHeight = 0.9;
  if (Math.abs(nx) > boxHalfWidth || Math.abs(ny) > boxHalfHeight) {
    return false;
  }

  // 🔧 숫자 stroke를 더 두껍게
  const thickness = 0.28;
  const activeSegs = DIGIT_SEGMENTS[digit] || [];
  let inSeg = false;

  if (activeSegs.includes(0)) {
    const y0 = -0.7;
    if (Math.abs(ny - y0) < thickness && Math.abs(nx) < boxHalfWidth) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(3)) {
    const y0 = 0.0;
    if (Math.abs(ny - y0) < thickness && Math.abs(nx) < boxHalfWidth) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(6)) {
    const y0 = 0.7;
    if (Math.abs(ny - y0) < thickness && Math.abs(nx) < boxHalfWidth) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(1)) {
    const x0 = -0.5;
    if (Math.abs(nx - x0) < thickness && ny >= -0.7 && ny <= 0.0) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(2)) {
    const x0 = 0.5;
    if (Math.abs(nx - x0) < thickness && ny >= -0.7 && ny <= 0.0) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(4)) {
    const x0 = -0.5;
    if (Math.abs(nx - x0) < thickness && ny >= 0.0 && ny <= 0.7) {
      inSeg = true;
    }
  }
  if (activeSegs.includes(5)) {
    const x0 = 0.5;
    if (Math.abs(nx - x0) < thickness && ny >= 0.0 && ny <= 0.7) {
      inSeg = true;
    }
  }

  return inSeg;
}

export const IshiharaPlate: React.FC<IshiharaPlateProps> = ({
  number,
  axis,
  deltaE,
  size = 280,
  seed,
}) => {
  const circles = useMemo<CircleInfo[]>(() => {
    const rng = mulberry32(seed ?? number);

    let L_base_mean: number;
    let base_a_center: number;
    let base_b_center: number;
    let relative_a_diff: number;
    let relative_b_diff: number;

    // deltaE가 너무 작아도 눈에 보이게 최소값 보장
    const baseDelta = Math.max(deltaE, 22);

    if (axis === "protan") {
      L_base_mean = 55.0;
      base_a_center = randUniform(rng, 5, 25);
      base_b_center = randUniform(rng, 5, 20);
      relative_a_diff = baseDelta * randUniform(rng, 1.0, 1.3);
      relative_b_diff = 0;
    } else if (axis === "deutan") {
      L_base_mean = 65.0;
      base_a_center = randUniform(rng, -10, 10);
      base_b_center = randUniform(rng, 10, 30);
      relative_a_diff = baseDelta * randUniform(rng, 1.0, 1.3);
      relative_b_diff = 0;
    } else {
      // tritan
      L_base_mean = 60.0;
      base_a_center = randUniform(rng, -5, 5);
      base_b_center = randUniform(rng, -20, 5);
      relative_a_diff = 0;
      relative_b_diff = baseDelta * randUniform(rng, 1.0, 1.3);
    }

    const bg_lab_base: [number, number, number] = [
      L_base_mean,
      base_a_center - relative_a_diff / 2,
      base_b_center - relative_b_diff / 2,
    ];
    const fg_lab_base: [number, number, number] = [
      L_base_mean,
      base_a_center + relative_a_diff / 2,
      base_b_center + relative_b_diff / 2,
    ];

    const centerX = size / 2;
    const centerY = size / 2;
    const radius = size * 0.45;

    // 적당히 빽빽한 정도
    const num_circles = 1800;
    const result: CircleInfo[] = [];

    for (let i = 0; i < num_circles; i++) {
      const angle = rng() * Math.PI * 2;
      const rDist = Math.sqrt(rng());
      const rr = rDist * radius;

      const x = centerX + rr * Math.cos(angle);
      const y = centerY + rr * Math.sin(angle);

      if (x < 0 || x >= size || y < 0 || y >= size) continue;

      const rv = rng();
      let cRadius: number;
      if (rv < 0.6) {
        cRadius = randInt(rng, 2, 4);
      } else if (rv < 0.9) {
        cRadius = randInt(rng, 5, 8);
      } else {
        cRadius = randInt(rng, 9, 12);
      }

      const inNumber = isInDigitMask(x, y, centerX, centerY, radius, number);

      // L variation을 줄여서 밝기 분포를 더 타이트하게
      const L_variation = 10.0;
      let randomL = randUniform(
        rng,
        L_base_mean - L_variation,
        L_base_mean + L_variation
      );
      randomL = Math.max(0, Math.min(100, randomL));

      const current_fg_lab: [number, number, number] = [
        randomL,
        fg_lab_base[1],
        fg_lab_base[2],
      ];
      const current_bg_lab: [number, number, number] = [
        randomL,
        bg_lab_base[1],
        bg_lab_base[2],
      ];

      let final_base: [number, number, number];
      let L_noise: number;
      let a_noise: number;
      let b_noise: number;

      if (inNumber) {
        // 숫자 영역: contamination 최소, 노이즈 작게
        const contamination = 0.01;
        final_base = rng() > contamination ? current_fg_lab : current_bg_lab;
        L_noise = randUniform(rng, -3, 3);
        a_noise = randUniform(rng, -6, 6);
        b_noise = randUniform(rng, -6, 6);
      } else {
        // 배경 영역: 약간 섞이고 노이즈는 좀 더 크게
        const contamination = 0.05;
        final_base = rng() > contamination ? current_bg_lab : current_fg_lab;
        L_noise = randUniform(rng, -8, 8);
        a_noise = randUniform(rng, -12, 12);
        b_noise = randUniform(rng, -12, 12);
      }

      // 숫자는 살짝 더 밝게, 배경은 살짝 어둡게
      let L_base = final_base[0] + L_noise;
      if (inNumber) {
        L_base += 4;
      } else {
        L_base -= 2;
      }

      const finalL = Math.max(0, Math.min(100, L_base));
      const finalA = final_base[1] + a_noise;
      const finalB = final_base[2] + b_noise;

      let [r8, g8, b8] = labToRgb(finalL, finalA, finalB);

      // RGB 살짝 jitter (banding 방지)
      r8 = Math.max(0, Math.min(255, r8 + randInt(rng, -1, 1)));
      g8 = Math.max(0, Math.min(255, g8 + randInt(rng, -1, 1)));
      b8 = Math.max(0, Math.min(255, b8 + randInt(rng, -1, 1)));

      result.push({
        x,
        y,
        r: cRadius,
        color: `rgb(${r8},${g8},${b8})`,
      });
    }

    return result;
  }, [axis, deltaE, size, seed, number]);

  return (
    <Svg width={size} height={size}>
      {circles.map((c, i) => (
        <Circle key={i} cx={c.x} cy={c.y} r={c.r} fill={c.color} />
      ))}
    </Svg>
  );
};
