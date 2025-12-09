// app/test-result.tsx
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo } from "react";
import {
  ColorValue,
  SafeAreaView,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { CVDType, deltaEToSeverity, useProfile } from "../hooks/useProfile";

type AxisKey = "protan" | "deutan" | "tritan";

const TYPE_COLORS: Record<"red" | "green" | "blue", [ColorValue, ColorValue]> =
  {
    red: ["#F5F5F5E3", "#F51F1F80"],
    green: ["#F5F5F5E3", "#00800080"],
    blue: ["#F5F5F5E3", "#1F4EF580"],
  };

const AXIS_META: Record<
  AxisKey,
  { labelKo: string; colorKey: "red" | "green" | "blue" }
> = {
  protan: { labelKo: "적색 (Protan)", colorKey: "red" },
  deutan: { labelKo: "녹색 (Deutan)", colorKey: "green" },
  tritan: { labelKo: "청색 (Tritan)", colorKey: "blue" },
};

function deltaEToScore(deltaE: number) {
  const severity = deltaEToSeverity(deltaE);
  const scorePercent = Math.round((1 - severity) * 100);
  return { severity, scorePercent };
}

// score(%) → deltaE 역변환 (예전 파라미터 지원용)
function scoreToDeltaE(score: number) {
  const MIN = 15;
  const MAX = 90;
  const s = Math.max(0, Math.min(100, score));
  const severity = 1 - s / 100; // score = (1 - severity) * 100
  const deltaE = MIN + severity * (MAX - MIN);
  return deltaE;
}

export default function TestResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    // 새 버전
    axis?: string;
    deltaE?: string;
    conf?: string;
    // 예전 버전
    type?: string;        // 예: "protan-red"
    score?: string;       // 예: "87"
    reliability?: string; // 예: "92"
  }>();

  const { setFromTest, save } = useProfile();

  // -----------------------------
  // 1) 축(axis) 결정 (새/옛 파라미터 모두 지원)
  // -----------------------------
  const axis: AxisKey = useMemo(() => {
    const raw = (params.axis ?? params.type ?? "protan").toLowerCase();

    // 더 구체적인 조건을 먼저 확인해서 "protan-blue" 같은 경우 올바르게 처리
    if (raw.includes("blue") || raw.includes("tritan")) return "tritan";
    if (raw.includes("green") || raw.includes("deutan")) return "deutan";
    if (raw.includes("red") || raw.includes("protan")) return "protan";

    return "protan";
  }, [params.axis, params.type]);

  // -----------------------------
  // 2) ΔE 계산
  //    - score(정답률%)로 deltaE 계산 (test-run에서 넘어옴)
  //    - 없으면 deltaE 파라미터 직접 사용
  //    - 둘 다 없으면 기본값
  // -----------------------------
  const deltaE = useMemo(() => {
    // score(정답률%)가 있으면 deltaE 역계산
    if (params.score) {
      const s = parseFloat(params.score as string);
      if (!Number.isNaN(s)) {
        return scoreToDeltaE(s);
      }
    }

    // deltaE 직접 전달
    if (params.deltaE) {
      const v = parseFloat(params.deltaE as string);
      if (!Number.isNaN(v)) return v;
    }

    return 35; // 완전 기본값
  }, [params.score, params.deltaE]);

  // -----------------------------
  // 3) 신뢰도(confidence) 계산
  //    - conf(0~1) 있으면 사용
  //    - 없고 reliability(%)면 /100
  // -----------------------------
  const confidence = useMemo(() => {
    if (params.conf) {
      const v = parseFloat(params.conf as string);
      if (!Number.isNaN(v)) return Math.max(0, Math.min(1, v));
    }

    if (params.reliability) {
      const r = parseFloat(params.reliability as string);
      if (!Number.isNaN(r)) return Math.max(0, Math.min(1, r / 100));
    }

    return 0.8;
  }, [params.conf, params.reliability]);

  // -----------------------------
  // 4) 화면에 보여줄 점수(%) 계산
  //    - score 쿼리가 있으면 그걸 우선 사용 (기존 동작 유지)
  //    - 없으면 ΔE → severity → score%로 계산
  // -----------------------------
  const { severity, scorePercent } = useMemo(() => {
    if (params.score) {
      const s = parseFloat(params.score as string);
      if (!Number.isNaN(s)) {
        const clamped = Math.max(0, Math.min(100, s));
        // 이 경우 severity는 ΔE 역에 맞춰서 다시 추정
        const d = deltaE;
        return {
          ...deltaEToScore(d),
          scorePercent: clamped,
        };
      }
    }
    return deltaEToScore(deltaE);
  }, [params.score, deltaE]);

  const reliabilityPercent = Math.round(confidence * 100);
  const axisMeta = AXIS_META[axis];

  // -----------------------------
  // 5) 테스트 결과 → 프로필 저장 (Zustand + AsyncStorage)
  // -----------------------------
  useEffect(() => {
    setFromTest(axis as CVDType, deltaE);
    save().catch((e) => console.warn("profile save error:", e));
  }, [axis, deltaE, setFromTest, save]);

  // -----------------------------
  // 6) UI
  // -----------------------------
  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: "#FFFFFF",
      }}
    >
      <ScrollView
        style={{
          flex: 1,
          backgroundColor: "#FFFFFF",
        }}
        contentContainerStyle={{
          alignItems: "center",
          paddingBottom: 0,
        }}
      >
        {/* 헤더 */}
        <Text
          style={{
            color: "#656565",
            fontSize: 30,
            marginTop: 27,
            marginBottom: 18,
          }}
        >
          {"테스트 결과"}
        </Text>

        <Text
          style={{
            color: "#9b8d8dff",
            fontSize: 14,
            textAlign: "center",
            marginBottom: 37,
            width: 284,
          }}
        >
          {"본 테스트는 참고용 보조 도구로 설계되었으며,\n의료적 판단을 대신할 수 없습니다."}
        </Text>

        {/* 결과 박스 */}
        <View
          style={{
            paddingTop: 2,
            marginBottom: 35,
            marginHorizontal: 11,
            width: "100%",
          }}
        >
          {/* 적색 결과 */}
          <View
            style={{
              backgroundColor: "#F5F5F5",
              borderColor: "#00000000",
              borderRadius: 20,
              borderWidth: 1,
              marginBottom: 24,
              marginHorizontal: 19,
            }}
          >
            <LinearGradient
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              colors={TYPE_COLORS.red}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                borderColor: "#00000000",
                borderRadius: 20,
                borderWidth: 1,
                paddingVertical: 21,
                paddingHorizontal: 19,
              }}
            >
              <Text
                style={{
                  color: "#FFFFFF",
                  fontSize: 15,
                }}
              >
                {"적색"}
              </Text>
              <Text
                style={{
                  color: "#FFFFFF",
                  fontSize: 15,
                }}
              >
                {axis === "protan" ? `${scorePercent}%` : "미선택"}
              </Text>
            </LinearGradient>
          </View>

          {/* 녹색 결과 */}
          <LinearGradient
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            colors={TYPE_COLORS.green}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              borderColor: "#0080001A",
              borderRadius: 20,
              borderWidth: 1,
              paddingVertical: 21,
              paddingHorizontal: 19,
              marginBottom: 24,
              marginHorizontal: 19,
            }}
          >
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 15,
              }}
            >
              {"녹색"}
            </Text>
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 15,
              }}
            >
              {axis === "deutan" ? `${scorePercent}%` : "미선택"}
            </Text>
          </LinearGradient>

          {/* 청색 결과 */}
          <LinearGradient
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            colors={TYPE_COLORS.blue}
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              borderColor: "#1F4EF51A",
              borderRadius: 20,
              borderWidth: 1,
              paddingVertical: 21,
              paddingHorizontal: 19,
              marginHorizontal: 19,
            }}
          >
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 15,
              }}
            >
              {"청색"}
            </Text>
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 15,
              }}
            >
              {axis === "tritan" ? `${scorePercent}%` : "미선택"}
            </Text>
          </LinearGradient>
        </View>

        {/* 해석 영역 */}
        <View
          style={{
            backgroundColor: "#F5F5F5E3",
            borderRadius: 10,
            paddingVertical: 40,
            paddingHorizontal: 31,
            marginBottom: 29,
            marginHorizontal: 36,
          }}
        >
          <Text
            style={{
              color: "#656565",
              fontSize: 15,
              textAlign: "center",
            }}
          >
            {`'${axisMeta.labelKo}' 계열 색상에 대한 구분력은\n일반 스펙트럼의 ${scorePercent}% 수준으로 확인되었습니다.\n(ΔE ≈ ${deltaE.toFixed(
              1
            )}, 신뢰도: ${reliabilityPercent}%)`}
          </Text>
        </View>

        {/* 버튼 */}
        <TouchableOpacity
          style={{
            alignItems: "center",
            backgroundColor: "#007AFF80",
            borderColor: "#1F4EF51A",
            borderRadius: 10,
            borderWidth: 1,
            paddingVertical: 19,
            marginBottom: 61,
            marginHorizontal: 28,
            width: "50%",
          }}
          onPress={() => router.replace("/camera-loading")}
        >
          <Text
            style={{
              color: "#FFFFFF",
              fontSize: 20,
            }}
          >
            {"카메라 생성하기"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
