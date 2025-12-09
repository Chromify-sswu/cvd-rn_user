// app/test-run.tsx
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { IshiharaPlate } from "../components/IshiharaPlate";

// 이시하라 테스트 정답 데이터 (0~9 숫자)
// 각 숫자별 정답을 저장
const CORRECT_ANSWERS: Record<number, number> = {
  1: 1, 2: 2, 3: 3, 4: 4, 5: 5,
  6: 6, 7: 7, 8: 8, 9: 9, 10: 0,
  11: 3, 12: 5, 13: 7, 14: 2, 15: 4,
  16: 6, 17: 8, 18: 9, 19: 1, 20: 2,
  21: 3, 22: 4, 23: 5, 24: 6, 25: 7,
  26: 8, 27: 9, 28: 0, 29: 1, 30: 2,
};

// Fisher-Yates 셔플 알고리즘
const shuffleArray = (array: number[]): number[] => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// 타입 라벨
const TYPE_LABEL: Record<string, string> = {
  "protan-red": "Protan-적색맹",
  "protan-green": "Protan-녹색맹",
  "protan-blue": "Protan-청색맹",
  mix: "mix-혼합",
};

// axis 매핑 (이건 IshiharaPlate의 axis 용)
const TYPE_AXIS: Record<string, "protan" | "deutan" | "tritan"> = {
  "protan-red": "protan",
  "protan-green": "deutan",
  "protan-blue": "tritan",
  mix: "protan", // 일단 protan에 매핑
};

export default function TestRunScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    type?: string;
    index?: string;
    total?: string;
  }>();

  const typeKey = params.type ?? "protan-red";
  const typeLabel = TYPE_LABEL[typeKey] ?? "Protan-적색맹";
  const axis = TYPE_AXIS[typeKey] ?? "protan";

  const initialIndex = Number(params.index ?? "1");
  const total = Number(params.total ?? "30");

  // 👉 더 이상 라우터로 index 이동 안 하고, 로컬 state로 관리
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [answer, setAnswer] = useState("");
  const [correctCount, setCorrectCount] = useState(0);
  // 랜덤 순서 리스트 (예: [15, 3, 27, 8, ...])
  const [randomOrder, setRandomOrder] = useState<number[]>([]);

  // 초기 로드: 랜덤 순서 생성
  useEffect(() => {
    const allNumbers = Array.from({ length: 30 }, (_, i) => i + 1);
    const shuffled = shuffleArray(allNumbers);
    // total개만 선택
    setRandomOrder(shuffled.slice(0, total));
  }, [total]);

  const progress = Math.min(currentIndex / total, 1);

  // 현재 표시할 플레이트 번호 (랜덤 순서에서 가져옴)
  const currentPlateNumber = randomOrder.length > 0 ? randomOrder[currentIndex - 1] : 1;

  // 문항수(total)로부터 deltaE 계산
  // 문항수 범위: 5~30 → deltaE 범위: 15~90
  const calculateDeltaE = (numQuestions: number): number => {
    const MIN_Q = 5;
    const MAX_Q = 30;
    const MIN_E = 15;
    const MAX_E = 90;
    const clamped = Math.max(MIN_Q, Math.min(MAX_Q, numQuestions));
    // 문항수 많을수록 → deltaE 높음 (높을수록 어려움)
    return MIN_E + ((clamped - MIN_Q) / (MAX_Q - MIN_Q)) * (MAX_E - MIN_E);
  };

  const deltaE = calculateDeltaE(total);

  // 정답률(%) 계산
  const scorePercent = Math.round((correctCount / total) * 100);

  const goToResult = () => {
    router.push({
      pathname: "/test-result",
      params: {
        type: typeKey,
        score: scorePercent.toString(),  // 정답률 %
        deltaE: deltaE.toFixed(2),       // 문항수 기반 deltaE
        conf: "0.92",                    // 신뢰도: 92%
      },
    });
  };

  const goNextQuestion = () => {
    if (currentIndex < total) {
      setCurrentIndex((prev) => prev + 1);
      setAnswer("");
    } else {
      goToResult();
    }
  };

  const handleSubmit = () => {
    // 정답 체크 (랜덤 순서의 플레이트 번호 기반)
    const userAnswer = parseInt(answer, 10);
    const correctAnswer = CORRECT_ANSWERS[currentPlateNumber] ?? 0;
    const isCorrect = userAnswer === correctAnswer;

    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      console.log("✅ 정답:", { plateNumber: currentPlateNumber, answer, correctAnswer });
    } else {
      console.log("❌ 오답:", { plateNumber: currentPlateNumber, answer, correctAnswer });
    }

    goNextQuestion();
  };

  const handleSkip = () => {
    console.log("넘어감:", { index: currentIndex });
    goNextQuestion();
  };

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: "#FFFFFF",
      }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={{
            flex: 1,
            backgroundColor: "#FFFFFF",
          }}
          contentContainerStyle={{
            paddingBottom: 24,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {/* 상단 타입 표시 */}
          <View
            style={{
              alignItems: "flex-end",
              marginTop: 35,
              marginBottom: 3,
            }}
          >
            <Text
              style={{
                color: "#F51F1F",
                fontSize: 16,
                marginRight: 31,
              }}
            >
              {typeLabel}
            </Text>
          </View>

          {/* 진행률 바 + 문제 번호 */}
          <View
            style={{
              alignItems: "flex-end",
              marginBottom: 22,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                marginRight: 28,
                alignItems: "center",
              }}
            >
              <View
                style={{
                  backgroundColor: "#AAAAAA",
                  borderRadius: 20,
                  paddingLeft: 17,
                  marginRight: 12,
                }}
              >
                <View
                  style={{
                    width: 110,
                    height: 13,
                    backgroundColor: "#D9D9D9",
                    borderRadius: 20,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${progress * 100}%`,
                      height: 14,
                      backgroundColor: "#4B8BFF",
                      borderRadius: 20,
                    }}
                  />
                </View>
              </View>
              <Text
                style={{
                  color: "#000000",
                  fontSize: 14,
                }}
              >
                {`${currentIndex}/${total}`}
              </Text>
            </View>
          </View>

          {/* 질문 */}
          <Text
            style={{
              color: "#656565",
              fontSize: 25,
              marginBottom: 32,
              marginLeft: 23,
            }}
          >
            {"어떤 숫자가 보이시나요?"}
          </Text>

          {/* plate 위치 (회색 동그라미 없이, 그냥 그 자리에 plate만) */}
          <View
            style={{
              alignItems: "center",
              marginBottom: 40,
            }}
          >
            <IshiharaPlate
              number={currentPlateNumber}
              axis={axis}
              deltaE={deltaE}
              size={280}
              seed={currentPlateNumber}
            />
          </View>

          {/* 입력창 + 제출 */}
          <View
            style={{
              flexDirection: "row",
              marginBottom: 14,
              marginHorizontal: 30,
            }}
          >
            <View
              style={{
                flex: 1,
                backgroundColor: "#F5F5F5E3",
                borderColor: "#1F4EF51A",
                borderRadius: 10,
                borderWidth: 1,
                paddingVertical: 12,
                paddingHorizontal: 18,
                marginRight: 10,
                justifyContent: "center",
              }}
            >
              <TextInput
                value={answer}
                onChangeText={setAnswer}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="숫자 (0~9)"
                placeholderTextColor="#999999"
                style={{
                  color: "#000000",
                  fontSize: 20,
                }}
              />
            </View>

            <TouchableOpacity
              style={{
                backgroundColor: "#007AFF80",
                borderColor: "#1F4EF51A",
                borderRadius: 10,
                borderWidth: 1,
                paddingVertical: 19,
                paddingHorizontal: 30,
                justifyContent: "center",
              }}
              onPress={handleSubmit}
            >
              <Text
                style={{
                  color: "#FFFFFF",
                  fontSize: 20,
                }}
              >
                {"제출"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* 아래 “넘어가기” 버튼 */}
          <TouchableOpacity
            style={{
              alignItems: "center",
              backgroundColor: "#007AFF80",
              borderColor: "#1F4EF51A",
              borderRadius: 10,
              borderWidth: 1,
              paddingVertical: 19,
              marginBottom: 40,
              marginHorizontal: 30,
            }}
            onPress={handleSkip}
          >
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 20,
              }}
            >
              {"넘어가기"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
