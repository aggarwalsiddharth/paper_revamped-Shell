import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  TouchableWithoutFeedback,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Colors } from "../constants/theme";
import { PaperItem, MachineName } from "../constants/mockData";
import { uploadImage } from "../lib/uploadImage";
import { useLang } from "../lib/i18n";

interface Props {
  visible: boolean;
  paper: PaperItem | null;
  orderNumber: string;
  busyMachines: Set<MachineName>;
  onClose: () => void;
  onStart: (paperId: string, machine: MachineName, openingWeight: number, openingImgUrl: string | null) => void;
}

export default function StartProductionSheet({
  visible,
  paper,
  orderNumber,
  busyMachines,
  onClose,
  onStart,
}: Props) {
  const { t } = useLang();
  const [selectedMachine, setSelectedMachine] = useState<MachineName | null>(null);
  const [openingWeight, setOpeningWeight] = useState("");
  const [weightImg, setWeightImg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedMachine(null);
      setOpeningWeight("");
      setWeightImg(null);
    }
  }, [visible]);

  if (!paper) return null;

  const isPartial = paper.status === "partial";
  const canStart = selectedMachine && openingWeight.trim().length > 0;

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t("Camera permission required", "कैमरे की अनुमति चाहिए"));
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.5,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]) {
      setWeightImg(result.assets[0].uri);
    }
  };

  const handleStart = async () => {
    if (!selectedMachine || !openingWeight.trim()) return;
    let imgUrl: string | null = null;
    if (weightImg) {
      setUploading(true);
      imgUrl = await uploadImage(weightImg, `opening/${paper.paperCode}`);
      setUploading(false);
    }
    onStart(paper.id, selectedMachine, parseFloat(openingWeight), imgUrl);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={s.backdrop}>
            <Pressable style={{ flex: 1 }} onPress={onClose} />
            <View style={s.sheet}>
              <View style={s.dragHandleRow}><View style={s.dragHandle} /></View>

              {/* Header */}
              <View style={s.header}>
                <View style={{ flex: 1 }}>
                  <Text style={s.headerTitle}>{paper.paperCode}</Text>
                  <Text style={s.headerSub}>{paper.paperName} · {paper.finish} · {orderNumber}</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={s.closeBtn}>
                  <Ionicons name="close" size={20} color="#fff" />
                </TouchableOpacity>
              </View>

              <View style={s.body}>
                {/* Qty info */}
                <View style={s.qtyRow}>
                  <View style={s.qtyBlock}>
                    <Text style={s.qtyLabel}>{t("Target Sheets", "कितनी शीट बनानी")}</Text>
                    <Text style={s.qtyValue}>{paper.sheetsRequested}</Text>
                  </View>
                  {isPartial && (
                    <View style={[s.qtyBlock, { backgroundColor: Colors.orangeLight, borderColor: Colors.orangeBorder }]}>
                      <Text style={[s.qtyLabel, { color: Colors.orange }]}>{t("Remaining", "बाकी")}</Text>
                      <Text style={[s.qtyValue, { color: Colors.orange }]}>{paper.sheetsRemaining}</Text>
                    </View>
                  )}
                </View>

                {/* Machine picker */}
                <Text style={s.fieldLabel}>{t("Select Machine", "मशीन चुनें")}</Text>
                <View style={s.machineRow}>
                  {(["4ft", "6ft"] as MachineName[]).map((m) => {
                    const isBusy = busyMachines.has(m);
                    const isSelected = selectedMachine === m;
                    const color = m === "4ft" ? Colors.machine4ft : Colors.machine6ft;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[
                          s.machineBtn,
                          isSelected && { backgroundColor: color, borderColor: color },
                          isBusy && s.machineBtnDisabled,
                        ]}
                        onPress={() => !isBusy && setSelectedMachine(m)}
                        disabled={isBusy}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="cube-outline" size={18} color={isBusy ? Colors.textFaint : isSelected ? "#fff" : color} />
                        <Text style={[s.machineBtnText, isSelected && { color: "#fff" }, isBusy && { color: Colors.textFaint }]}>{m}</Text>
                        {isBusy && <Text style={s.busyLabel}>{t("BUSY", "चालू")}</Text>}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Opening weight + photo */}
                <Text style={s.fieldLabel}>{t("Opening Weight (kg)", "शुरुआती वज़न (kg)")}</Text>
                <View style={s.weightRow}>
                  <TextInput
                    style={[s.input, { flex: 1, marginBottom: 0 }]}
                    keyboardType="numeric"
                    placeholder={t("Enter weight", "वज़न डालें")}
                    placeholderTextColor={Colors.textFaint}
                    value={openingWeight}
                    onChangeText={setOpeningWeight}
                  />
                  <TouchableOpacity style={s.cameraBtn} onPress={takePhoto} activeOpacity={0.7}>
                    {weightImg ? (
                      <Image source={{ uri: weightImg }} style={s.cameraPreview} />
                    ) : (
                      <Ionicons name="camera" size={22} color="#3B82F6" />
                    )}
                  </TouchableOpacity>
                </View>

                {/* Submit */}
                <TouchableOpacity
                  style={[s.submitBtn, !canStart && s.submitBtnDisabled]}
                  disabled={!canStart || uploading}
                  onPress={handleStart}
                  activeOpacity={0.7}
                >
                  <Ionicons name="play-circle" size={20} color="#fff" />
                  <Text style={s.submitBtnText}>{uploading ? t("Uploading...", "अपलोड हो रहा...") : t("Start Production", "काम शुरू करें")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingBottom: Platform.OS === "ios" ? 34 : 16,
    maxHeight: "90%",
    elevation: 20, shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 12,
  },
  dragHandleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 6 },
  dragHandle: { width: 36, height: 4, backgroundColor: Colors.textLightest, borderRadius: 2 },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 12,
    backgroundColor: Colors.headerBg, marginHorizontal: 16, borderRadius: 12,
  },
  headerTitle: { fontSize: 16, fontWeight: "900", color: "#fff" },
  headerSub: { fontSize: 12, color: Colors.textFaint, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)", justifyContent: "center", alignItems: "center",
  },
  body: { paddingHorizontal: 20, paddingTop: 16 },
  qtyRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
  qtyBlock: {
    flex: 1, backgroundColor: Colors.inputBg, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: Colors.border,
  },
  qtyLabel: { fontSize: 11, fontWeight: "700", color: Colors.textFaint, textTransform: "uppercase", letterSpacing: 0.3 },
  qtyValue: { fontSize: 20, fontWeight: "900", color: Colors.textPrimary, marginTop: 4 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: Colors.textMuted, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 8 },
  machineRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
  machineBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    paddingVertical: 14, borderRadius: 12, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.background,
  },
  machineBtnText: { fontSize: 16, fontWeight: "900", color: Colors.textPrimary },
  machineBtnDisabled: { backgroundColor: Colors.inputBg, borderColor: Colors.border, opacity: 0.5 },
  busyLabel: { fontSize: 8, fontWeight: "900", color: Colors.error, marginLeft: 4 },
  weightRow: { flexDirection: "row", gap: 10, marginBottom: 20, alignItems: "center" },
  input: {
    backgroundColor: Colors.inputBg, borderRadius: 10, padding: 14,
    fontSize: 16, fontWeight: "600", color: Colors.headerBg,
  },
  cameraBtn: {
    width: 52, height: 52, borderRadius: 12, borderWidth: 2, borderColor: "#BFDBFE", borderStyle: "dashed",
    backgroundColor: "#EFF6FF", justifyContent: "center", alignItems: "center", overflow: "hidden",
  },
  cameraPreview: { width: 52, height: 52, borderRadius: 10 },
  submitBtn: {
    height: 48, borderRadius: 12, backgroundColor: Colors.success,
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6,
  },
  submitBtnDisabled: { backgroundColor: Colors.disabledBg },
  submitBtnText: { fontSize: 14, fontWeight: "900", color: "#fff", letterSpacing: 0.3 },
});
