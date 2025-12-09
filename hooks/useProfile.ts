// hooks/useProfile.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

export type CVDType = "protan" | "deutan" | "tritan";
export type UserVec = [number, number, number, number];

type State = {
  cvdType: CVDType;
  deltaE: number;        // 테스트에서 나온 raw ΔE
  severity: number;      // 0~1 (ΔE를 기반으로 환산한 정도)
  hasCalibrated: boolean;
  userVec: UserVec;      // [one-hot(3), deltaE]

  setType: (t: CVDType) => void;
  setDeltaE: (d: number) => void;
  setSeverity: (v: number) => void;
  setHasCalibrated: (v: boolean) => void;

  // 테스트 결과 한 번에 반영
  setFromTest: (axis: CVDType, deltaE: number) => void;

  save: () => Promise<void>;
  load: () => Promise<void>;
};

const KEY = "chromify.profile.v2";

// ΔE → 0~1 severity (ΔE 낮을수록 좋으니까, MIN에서 MAX까지 매핑)
export function deltaEToSeverity(deltaE: number): number {
  const MIN = 15;
  const MAX = 90;
  const c = Math.max(MIN, Math.min(MAX, deltaE)); // [15,90] 클램프
  // MIN일 때 0, MAX일 때 1
  return (c - MIN) / (MAX - MIN);
}

function axisToOneHot(axis: CVDType): [number, number, number] {
  switch (axis) {
    case "protan":
      return [1, 0, 0];
    case "deutan":
      return [0, 1, 0];
    case "tritan":
      return [0, 0, 1];
    default:
      return [0, 1, 0];
  }
}

// ✅ 스펙: [one-hot, deltaE(raw)]
function buildUserVec(axis: CVDType, deltaE: number): UserVec {
  const [p, d, t] = axisToOneHot(axis);
  return [p, d, t, deltaE];
}

export const useProfile = create<State>((set, get) => ({
  cvdType: "deutan",
  deltaE: 35,                          // 기본값 적당히
  severity: deltaEToSeverity(35),
  hasCalibrated: false,
  userVec: buildUserVec("deutan", 35),

  setType: (t) =>
    set((state) => ({
      cvdType: t,
      userVec: buildUserVec(t, state.deltaE),
    })),

  setDeltaE: (d) =>
    set((state) => ({
      deltaE: d,
      severity: deltaEToSeverity(d),
      userVec: buildUserVec(state.cvdType, d),
    })),

  // 필요하면 강제로 severity만 직접 손대고 싶을 때 사용 (일반적으로는 setDeltaE/setFromTest 쓰면 됨)
  setSeverity: (v) =>
    set({
      severity: Math.max(0, Math.min(1, v)),
    }),

  setHasCalibrated: (v) => set({ hasCalibrated: v }),

  // ✅ 스트림릿 테스트 결과를 한 번에 넣는 함수
  setFromTest: (axis: CVDType, deltaE: number) => {
    const severity = deltaEToSeverity(deltaE);
    set({
      cvdType: axis,
      deltaE,
      severity,
      hasCalibrated: true,
      userVec: buildUserVec(axis, deltaE),
    });
  },

  // ----------------- 영구 저장 -----------------
  save: async () => {
    const { cvdType, deltaE, severity, hasCalibrated } = get();
    const data = JSON.stringify({
      cvdType,
      deltaE,
      severity,
      hasCalibrated,
    });
    await AsyncStorage.setItem(KEY, data);
  },

  load: async () => {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    try {
      const p = JSON.parse(raw);
      const axis: CVDType = p.cvdType ?? "deutan";
      const deltaE: number =
        typeof p.deltaE === "number" ? p.deltaE : 35;
      const severity: number =
        typeof p.severity === "number"
          ? p.severity
          : deltaEToSeverity(deltaE);
      const hasCalibrated = !!p.hasCalibrated;

      set({
        cvdType: axis,
        deltaE,
        severity,
        hasCalibrated,
        userVec: buildUserVec(axis, deltaE),
      });
    } catch (e) {
      console.warn("profile load parse error:", e);
    }
  },
}));
