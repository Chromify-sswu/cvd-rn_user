// app/camera.tsx

import { CameraView, useCameraPermissions } from "expo-camera";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";

import { useProfile } from "../hooks/useProfile";

// 🔗 FastAPI 서버 주소 (Render 배포 URL)
const API_BASE = "https://cvd-api-zgly.onrender.com";
// 로컬에서 테스트할 때는 아래처럼 바꿔 쓰면 됨
// const API_BASE = "http://192.168.123.135:8000";

export default function CameraPage() {
  // ------------ HOOKS (항상 맨 위에 전부 호출) ------------
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<"front" | "back">("back");
  const [page, setPage] = useState<0 | 1>(1); // 0: 원본(라이브), 1: 보정 결과 화면
  const [flash, setFlash] = useState<"off" | "on">("off");

  const [mediaPermission, requestMediaPermission] =
    MediaLibrary.usePermissions();

  const camRef = useRef<CameraView | null>(null);

  // 보정 결과 이미지 / 로딩 상태
  const [correctedUri, setCorrectedUri] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const { cvdType, severity, userVec, hasCalibrated, load, deltaE } =
    useProfile();

  // 프로필 로드
  useEffect(() => {
    load().catch((e) => console.warn("profile load error:", e));
  }, [load]);

  // 디버그용
  useEffect(() => {
    console.log("API_BASE =", API_BASE);
    console.log("Camera profile:", {
      cvdType,
      severity,
      deltaE,
      hasCalibrated,
      userVec,
    });
  }, [cvdType, severity, deltaE, hasCalibrated, userVec]);

  // 🔴🟢🔵 보정 오버레이 색
  const overlayStyle = useMemo(() => {
    if (!hasCalibrated) return { backgroundColor: "transparent" };

    const alpha = 0.12 + severity * 0.25; // 0.12 ~ 0.37
    let rgb: [number, number, number];

    if (cvdType === "protan") rgb = [255, 64, 64];
    else if (cvdType === "deutan") rgb = [64, 200, 64];
    else rgb = [64, 120, 255];

    const [r, g, b] = rgb;
    return { backgroundColor: `rgba(${r}, ${g}, ${b}, ${alpha})` };
  }, [cvdType, severity, hasCalibrated]);

  // 🔁 느린 실시간: page === 1 + hasCalibrated + 권한 있을 때만 주기적으로 프레임 캡쳐
  useEffect(() => {
    if (!permission?.granted) return;
    if (page !== 1) return;
    if (!hasCalibrated) return;

    console.log("🔁 느린 실시간 모드 시작");
    const intervalMs = 1200;

    const timer = setInterval(() => {
      captureAndSend();
    }, intervalMs);

    return () => {
      console.log("⏹ 느린 실시간 모드 정지");
      clearInterval(timer);
    };
    // captureAndSend는 함수라 deps에 안 넣고, 내부에서 최신 state를 쓰게 설계
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    permission?.granted,
    page,
    hasCalibrated,
    cvdType,
    deltaE,
    JSON.stringify(userVec),
  ]);

  // ------------- 여기서부터는 조건부 return OK -------------
  if (!permission) {
    return <View style={styles.center} />;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>카메라 권한이 필요합니다</Text>
        <TouchableOpacity
          style={[styles.circleButton, styles.neonButton]}
          onPress={requestPermission}
        >
          <Text style={styles.circleButtonText}>권한 허용</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ----------------- FastAPI 연결 테스트 (/ping) -----------------
  const testBackend = async () => {
    try {
      const res = await fetch(`${API_BASE}/ping`);
      console.log("GET /ping status:", res.status);
      const text = await res.text();
      console.log("GET /ping body:", text);
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        json = text;
      }
      alert("백엔드 응답: " + JSON.stringify(json));
    } catch (e) {
      console.warn("ping 실패:", e);
      alert("ping 실패: " + String(e));
    }
  };

  // ----------------- 공통: 백엔드로 이미지 보내는 함수 -----------------
  const sendToBackend = async (base64?: string | null) => {
    if (!base64) {
      alert("이미지 base64 데이터가 없습니다.");
      return;
    }

    console.log("base64 length:", base64.length);

    try {
      setIsProcessing(true);

      const res = await fetch(`${API_BASE}/correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: base64,
          user_vec: userVec, // [p, d, t, deltaE]
        }),
      });

      console.log("POST /correct status:", res.status);

      if (!res.ok) {
        const text = await res.text();
        console.warn("백엔드 응답 에러 본문:", text);
        alert(`백엔드 오류: ${res.status}\n${text.slice(0, 200)}`);
        return;
      }

      const json = await res.json();
      const uri = `data:image/png;base64,${json.corrected_image}`;
      setCorrectedUri(uri);
      setPage(1);
    } catch (e) {
      console.warn("sendToBackend 실패:", e);
      alert("보정 서버 통신 중 오류가 발생했어요:\n" + String(e));
    } finally {
      setIsProcessing(false);
    }
  };

  // ----------------- 느린 실시간용: 한 프레임 캡쳐 + 전송 -----------------
  const captureAndSend = async () => {
    if (!camRef.current) return;
    if (isProcessing) return; // 이전 요청 처리 중이면 스킵

    try {
      const photo = await camRef.current.takePictureAsync({
        quality: 0.4,
        base64: true,
        skipProcessing: true as any, // 타입 에러 나면 이 옵션 지워도 됨
      });
      console.log("streaming frame uri:", photo.uri);
      await sendToBackend(photo.base64);
    } catch (e) {
      console.warn("captureAndSend 실패:", e);
    }
  };

  // ----------------- 버튼용 이벤트 핸들러들 -----------------
  const handleTakePhoto = async () => {
    if (!camRef.current) return;

    try {
      const photo = await camRef.current.takePictureAsync({
        quality: 0.8,
        base64: true,
      });
      console.log("photo uri:", photo.uri);

      let perm = mediaPermission;
      if (!perm || !perm.granted) {
        const newPerm = await requestMediaPermission();
        if (!newPerm.granted) {
          alert("사진을 저장하려면 앨범 권한이 필요합니다.");
          return;
        }
        perm = newPerm;
      }

      await MediaLibrary.createAssetAsync(photo.uri);
      console.log("사진이 갤러리에 저장되었습니다 ✅");

      await sendToBackend(photo.base64);
    } catch (e) {
      console.warn("takePicture 실패:", e);
      alert("사진 촬영 중 오류가 발생했어요.");
    }
  };

  const handleOpenGallery = async () => {
    const { status } =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (status !== "granted") {
      alert("갤러리 접근 권한이 필요합니다.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.4,
      base64: true,
    });

    if (!result.canceled && result.assets?.length > 0) {
      const picked = result.assets[0];
      console.log("선택된 이미지:", picked.uri);
      console.log("현재 userVec:", userVec);

      await sendToBackend(picked.base64 ?? null);
    }
  };

  const toggleFlash = () => {
    setFlash((prev) => (prev === "off" ? "on" : "off"));
  };

  const togglePage = () => {
    setPage((p) => (p === 0 ? 1 : 0));
  };

  // --------------------------- UI ---------------------------
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.header}>스와이프 없이 버튼으로 원본/보정 전환</Text>

      <View style={styles.cameraWrap}>
        <CameraView
          ref={camRef}
          style={{ flex: 1 }}
          facing={facing}
          flash={flash}
        />

        {page === 1 && correctedUri && (
          <Image
            source={{ uri: correctedUri }}
            style={StyleSheet.absoluteFillObject}
            // 🔧 cover → contain 으로 변경하여 정사각 이미지를 찌그러뜨리지 않게
            resizeMode="contain"
          />
        )}

        {page === 1 && !correctedUri && (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, overlayStyle]}
          />
        )}

        {isProcessing && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" />
            <Text style={{ color: "white", marginTop: 8 }}>보정 중...</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.switchFacingBtn}
          onPress={() =>
            setFacing((p) => (p === "back" ? "front" : "back"))
          }
        >
          <Text style={{ color: "white", fontSize: 18 }}>↻</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.infoBox}>
        {page === 0 ? (
          <Text style={styles.pageTitle}>원본 화면 (라이브 카메라)</Text>
        ) : hasCalibrated ? (
          <Text style={styles.pageTitle}>
            보정 화면(느린 실시간) — {cvdType} / {severity.toFixed(2)}
          </Text>
        ) : (
          <Text style={styles.pageTitle}>
            보정 화면 — 아직 캘리브레이션 전 입니다
          </Text>
        )}
        {page === 1 && (
          <Text style={styles.helper}>
            userVec: {JSON.stringify(userVec)}
          </Text>
        )}
      </View>

      <View style={styles.bottomBarGlass}>
        <TouchableOpacity
          style={[styles.circleButton, styles.neonButton]}
          onPress={toggleFlash}
        >
          <Text style={styles.circleButtonText}>
            {flash === "off" ? "⚡" : "⚡︎"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.circleButton, styles.neonPink]}
          onPress={handleTakePhoto}
        >
          <Text style={styles.circleButtonText}>◎</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.circleButton, styles.neonButton]}
          onPress={handleOpenGallery}
        >
          <Text style={styles.circleButtonText}>🖼</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.circleButton, styles.neonButton]}
          onPress={togglePage}
        >
          <Text style={styles.circleButtonText}>⇆</Text>
        </TouchableOpacity>

        {/* /ping 테스트 버튼 */}
        <TouchableOpacity
          style={[styles.circleButton, styles.neonButton]}
          onPress={testBackend}
        >
          <Text style={styles.circleButtonText}>🛰</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b1020" },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0b1020",
  },

  title: { color: "#fff", fontSize: 18, marginBottom: 12 },
  header: { color: "#E5E7EB", textAlign: "center", paddingVertical: 8 },

  cameraWrap: {
    flex: 1,
    marginHorizontal: 10,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#111827",
  },

  switchFacingBtn: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },

  infoBox: {
    paddingTop: 8,
    alignItems: "center",
    paddingBottom: 4,
  },

  pageTitle: {
    color: "#c7d2fe",
    marginBottom: 4,
    fontWeight: "600",
    fontSize: 16,
  },

  helper: {
    color: "#9CA3AF",
    marginTop: 4,
    textAlign: "center",
    fontSize: 12,
  },

  bottomBarGlass: {
    position: "absolute",
    bottom: 22,
    left: 0,
    right: 0,
    marginHorizontal: 40,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 20,
    shadowColor: "#00E5FF",
    shadowOpacity: 0.2,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },

  circleButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },

  circleButtonText: {
    fontSize: 24,
    color: "white",
    fontWeight: "700",
  },

  neonButton: {
    backgroundColor: "rgba(0,229,255,0.15)",
    borderWidth: 1,
    borderColor: "#00E5FF",
  },

  neonPink: {
    backgroundColor: "rgba(255,123,229,0.2)",
    borderWidth: 1,
    borderColor: "#FF7BE5",
  },

  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.35)",
  },
});
