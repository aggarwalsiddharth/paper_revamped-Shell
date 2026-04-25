import React, { useState, useEffect, useMemo } from "react";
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
import { PaperItem, sizeToAreaM2 } from "../constants/mockData";
import { uploadImage } from "../lib/uploadImage";
import { useLang } from "../lib/i18n";

interface Props {
  visible: boolean;
  paper: PaperItem | null;
  orderNumber: string;
  /** Other items in the same paper group (different finishes) for overflow */
  siblings: PaperItem[];
  onClose: () => void;
  onCompleteMulti: (
    allocations: { paperId: string; qtyProduced: number }[],
    closingWeight: number,
    remarks: string,
    closingImgUrl: string | null,
    paperGsm: number | null,
    wastage: number | null
  ) => void;
}

interface Allocation {
  item: PaperItem;
  qty: number;
}

export default function CloseProductionSheet({
  visible,
  paper,
  orderNumber,
  siblings,
  onClose,
  onCompleteMulti,
}: Props) {
  const { t } = useLang();
  const [closingWeight, setClosingWeight] = useState("");
  const [qtyProduced, setQtyProduced] = useState("");
  const [paperGsm, setPaperGsm] = useState("");
  const [remarks, setRemarks] = useState("");
  const [weightImg, setWeightImg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setClosingWeight("");
      setQtyProduced("");
      setPaperGsm(paper?.gsm ? String(paper.gsm) : "");
      setRemarks("");
      setWeightImg(null);
    }
  }, [visible, paper]);

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert(t("Camera permission required", "कैमरे की अनुमति चाहिए")); return; }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5 });
    if (!result.canceled && result.assets[0]) setWeightImg(result.assets[0].uri);
  };

  const totalProduced = parseInt(qtyProduced) || 0;

  // Build overflow allocation: current item first, then siblings with remaining > 0
  const overflowTargets = useMemo(() => {
    if (!paper) return [];
    const targets: PaperItem[] = [paper];
    for (const sib of siblings) {
      if (sib.id !== paper.id && sib.sheetsRemaining > 0 && sib.status !== "in_progress") {
        targets.push(sib);
      }
    }
    return targets;
  }, [paper, siblings]);

  // Calculate allocations based on total produced
  const allocations = useMemo((): Allocation[] => {
    // Stock production: no requirement cap, all sheets go to the single item
    const isStock = overflowTargets.length === 1 && overflowTargets[0]?.sheetsRequested === 0;
    if (isStock) {
      return [{ item: overflowTargets[0], qty: totalProduced }];
    }
    let remaining = totalProduced;
    return overflowTargets.map((item) => {
      const qty = Math.min(remaining, item.sheetsRemaining);
      remaining -= qty;
      return { item, qty };
    });
  }, [totalProduced, overflowTargets]);

  if (!paper) return null;

  const machineColor =
    paper.machine === "4ft" ? Colors.machine4ft : Colors.machine6ft;

  const startDate = paper.startTime ? new Date(paper.startTime) : null;
  const startTimeStr = startDate
    ? startDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "--";
  const elapsed = startDate
    ? Math.floor((Date.now() - startDate.getTime()) / 60000)
    : 0;

  const isStock = paper.sheetsRequested === 0;
  const canSubmit = closingWeight.trim().length > 0 && totalProduced > 0;
  const excessSheets = isStock
    ? 0
    : Math.max(0, totalProduced - overflowTargets.reduce((s, t) => s + t.sheetsRemaining, 0));

  // Wastage calculation: consumption − (sheets × sheet_area × gsm / 1000)
  const consumption = Math.max(
    0,
    (paper.openingWeight ?? 0) - (parseFloat(closingWeight) || 0)
  );
  const sheetArea = sizeToAreaM2(paper.size || "8X4");
  const gsmNum = parseFloat(paperGsm) || 0;
  const theoreticalWeight = totalProduced * sheetArea * gsmNum / 1000;
  const wastageKg = gsmNum > 0 && totalProduced > 0
    ? Math.max(0, consumption - theoreticalWeight)
    : null;
  const wastagePct = wastageKg !== null && consumption > 0
    ? (wastageKg / consumption) * 100
    : null;

  const handleComplete = async () => {
    if (!canSubmit) return;
    let imgUrl: string | null = null;
    if (weightImg) {
      setUploading(true);
      imgUrl = await uploadImage(weightImg, `closing/${paper.paperCode}`);
      setUploading(false);
    }
    const result = allocations
      .filter((a) => a.qty > 0)
      .map((a) => ({ paperId: a.item.id, qtyProduced: a.qty }));
    onCompleteMulti(
      result,
      parseFloat(closingWeight),
      remarks.trim(),
      imgUrl,
      gsmNum > 0 ? gsmNum : null,
      wastageKg,
    );
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={s.backdrop}>
            <Pressable style={{ flex: 1 }} onPress={onClose} />
            <View style={s.sheet}>
              {/* Drag handle */}
              <View style={s.dragHandleRow}>
                <View style={s.dragHandle} />
              </View>

              {/* Header */}
              <View style={s.header}>
                <View style={{ flex: 1 }}>
                  <Text style={s.headerTitle}>{paper.paperCode}</Text>
                  <Text style={s.headerSub}>
                    {paper.paperName} · {orderNumber}
                  </Text>
                </View>
                <View style={[s.machineBadge, { backgroundColor: machineColor }]}>
                  <Ionicons name="cube" size={12} color="#fff" />
                  <Text style={s.machineBadgeText}>{paper.machine}</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={s.closeBtn}>
                  <Ionicons name="close" size={20} color="#fff" />
                </TouchableOpacity>
              </View>

              {/* Body */}
              <View style={s.body}>
                {/* Running info */}
                <View style={s.infoRow}>
                  <View style={s.infoBlock}>
                    <Text style={s.infoLabel}>{t("Started", "शुरू हुआ")}</Text>
                    <Text style={s.infoValue}>{startTimeStr}</Text>
                  </View>
                  <View style={s.infoBlock}>
                    <Text style={s.infoLabel}>{t("Elapsed", "कितना समय")}</Text>
                    <Text style={s.infoValue}>{elapsed} min</Text>
                  </View>
                  <View style={s.infoBlock}>
                    <Text style={s.infoLabel}>{t("Remaining", "बाकी")}</Text>
                    <Text style={s.infoValue}>{paper.sheetsRemaining}</Text>
                  </View>
                </View>

                {/* Inputs row */}
                <View style={s.inputRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.fieldLabel}>{t("Closing Weight (kg)", "अंतिम वज़न (kg)")}</Text>
                    <View style={s.weightRow}>
                      <TextInput
                        style={[s.input, { flex: 1, marginBottom: 0 }]}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor={Colors.textFaint}
                        value={closingWeight}
                        onChangeText={setClosingWeight}
                      />
                      <TouchableOpacity style={s.cameraBtn} onPress={takePhoto} activeOpacity={0.7}>
                        {weightImg ? (
                          <Image source={{ uri: weightImg }} style={s.cameraPreview} />
                        ) : (
                          <Ionicons name="camera" size={18} color="#3B82F6" />
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.fieldLabel}>{t("Total Sheets Cut", "कितनी शीट कटीं")}</Text>
                    <TextInput
                      style={s.input}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor={Colors.textFaint}
                      value={qtyProduced}
                      onChangeText={setQtyProduced}
                    />
                  </View>
                </View>

                {/* GSM + wastage row */}
                <View style={s.inputRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.fieldLabel}>{t("Paper GSM", "पेपर GSM")}</Text>
                    <TextInput
                      style={s.input}
                      keyboardType="numeric"
                      placeholder="0"
                      placeholderTextColor={Colors.textFaint}
                      value={paperGsm}
                      onChangeText={setPaperGsm}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.fieldLabel}>{t("Wastage (auto)", "कितना बर्बाद (अपने आप)")}</Text>
                    <View style={[s.input, s.wastageBox]}>
                      {wastageKg !== null ? (
                        <>
                          <Text style={s.wastageKg}>{wastageKg.toFixed(1)} kg</Text>
                          {wastagePct !== null && (
                            <Text style={[
                              s.wastagePct,
                              wastagePct > 10 && { color: Colors.error },
                            ]}>
                              {wastagePct.toFixed(1)}%
                            </Text>
                          )}
                        </>
                      ) : (
                        <Text style={s.wastageEmpty}>—</Text>
                      )}
                    </View>
                  </View>
                </View>

                {/* Allocation preview */}
                {totalProduced > 0 && (
                  <View style={s.allocSection}>
                    <Text style={s.allocTitle}>{t("Allocation", "बंटवारा")}</Text>
                    {allocations.map((a) => {
                      if (a.qty === 0 && a.item.id !== paper.id) return null;
                      const isFull = a.qty >= a.item.sheetsRemaining;
                      const bal = a.item.sheetsRemaining - a.qty;
                      return (
                        <View key={a.item.id} style={s.allocRow}>
                          <Text style={s.allocFinish}>{a.item.finish}</Text>
                          <Text style={s.allocQty}>{a.qty}</Text>
                          <Text style={s.allocOf}>/ {a.item.sheetsRemaining}</Text>
                          {isFull ? (
                            <Ionicons name="checkmark-circle" size={14} color={Colors.success} />
                          ) : a.qty > 0 ? (
                            <Text style={s.allocBal}>{bal} {t("bal", "बाकी")}</Text>
                          ) : (
                            <Text style={s.allocNone}>—</Text>
                          )}
                        </View>
                      );
                    })}
                    {excessSheets > 0 && (
                      <View style={s.allocRow}>
                        <Text style={[s.allocFinish, { color: Colors.warning }]}>{t("Excess", "ज़्यादा")}</Text>
                        <Text style={[s.allocQty, { color: Colors.warning }]}>+{excessSheets}</Text>
                      </View>
                    )}
                  </View>
                )}

                {/* Remarks */}
                <Text style={s.fieldLabel}>{t("Remarks (optional)", "टिप्पणी (ज़रूरी नहीं)")}</Text>
                <TextInput
                  style={[s.input, { height: 44 }]}
                  placeholder={t("Any notes...", "कुछ लिखना हो तो...")}
                  placeholderTextColor={Colors.textFaint}
                  value={remarks}
                  onChangeText={setRemarks}
                />

                {/* Submit */}
                <TouchableOpacity
                  style={[s.submitBtn, !canSubmit && s.submitBtnDisabled]}
                  disabled={!canSubmit || uploading}
                  onPress={handleComplete}
                  activeOpacity={0.7}
                >
                  <Ionicons name="checkmark-circle" size={20} color="#fff" />
                  <Text style={s.submitBtnText}>{uploading ? t("Uploading...", "अपलोड हो रहा...") : t("Close Production", "काम बंद करें")}</Text>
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
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: Platform.OS === "ios" ? 34 : 16,
    maxHeight: "90%",
    elevation: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  dragHandleRow: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  dragHandle: {
    width: 36,
    height: 4,
    backgroundColor: Colors.textLightest,
    borderRadius: 2,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: Colors.headerBg,
    marginHorizontal: 16,
    borderRadius: 12,
    gap: 10,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#fff",
  },
  headerSub: {
    fontSize: 12,
    color: Colors.textFaint,
    marginTop: 2,
  },
  machineBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  machineBadgeText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "900",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  infoRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  infoBlock: {
    flex: 1,
    backgroundColor: Colors.inputBg,
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  infoLabel: {
    fontSize: 9,
    fontWeight: "700",
    color: Colors.textFaint,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  infoValue: {
    fontSize: 15,
    fontWeight: "800",
    color: Colors.textPrimary,
    marginTop: 2,
  },
  inputRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    fontWeight: "600",
    color: Colors.headerBg,
    marginBottom: 12,
  },
  wastageBox: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  wastageKg: {
    fontSize: 16,
    fontWeight: "900",
    color: Colors.headerBg,
  },
  wastagePct: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
  },
  wastageEmpty: {
    fontSize: 16,
    fontWeight: "600",
    color: Colors.textFaint,
  },

  weightRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  cameraBtn: {
    width: 44, height: 44, borderRadius: 10, borderWidth: 2, borderColor: "#BFDBFE", borderStyle: "dashed",
    backgroundColor: "#EFF6FF", justifyContent: "center", alignItems: "center", overflow: "hidden",
  },
  cameraPreview: { width: 44, height: 44, borderRadius: 8 },

  /* ── allocation preview ─────────────── */
  allocSection: {
    backgroundColor: Colors.inputBg,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  allocTitle: {
    fontSize: 9,
    fontWeight: "700",
    color: Colors.textFaint,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  allocRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  allocFinish: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.textPrimary,
    width: 60,
  },
  allocQty: {
    fontSize: 14,
    fontWeight: "900",
    color: Colors.textPrimary,
  },
  allocOf: {
    fontSize: 11,
    fontWeight: "500",
    color: Colors.textFaint,
  },
  allocBal: {
    fontSize: 10,
    fontWeight: "700",
    color: Colors.warning,
    marginLeft: "auto",
  },
  allocNone: {
    fontSize: 10,
    color: Colors.textFaint,
  },

  submitBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: Colors.machine4ft,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  submitBtnDisabled: {
    backgroundColor: Colors.disabledBg,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 0.3,
  },
});
