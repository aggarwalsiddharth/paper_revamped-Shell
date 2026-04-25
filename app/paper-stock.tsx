import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  Image,
  Modal,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  TouchableWithoutFeedback,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { useLang } from "../lib/i18n";

const PLACEHOLDER_IMG = "https://placehold.co/100x100/eee/ccc?text=Paper";
const LOW_STOCK_THRESHOLD = 250;

interface PaperRow {
  paper_code: string;
  paper_name: string;
  paper_gsm: number | null;
  paper_stock: number | null;
  ac_room_stock: number | null;
  paper_url: string | null;
}

type FilterMode = "all" | "low";

export default function PaperStockScreen() {
  const { t } = useLang();
  const [papers, setPapers] = useState<PaperRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [addModal, setAddModal] = useState<PaperRow | null>(null);
  const [addQty, setAddQty] = useState("");

  const fetchPapers = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("det_paper_stock_duplicate")
      .select("paper_code, paper_name, paper_gsm, paper_stock, ac_room_stock, paper_url")
      .order("paper_code", { ascending: true });
    setPapers((data as PaperRow[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchPapers();
  }, []);

  const filtered = papers.filter((p) => {
    const q = search.toLowerCase();
    const matchesSearch = !q || p.paper_code.toLowerCase().includes(q) || (p.paper_name ?? "").toLowerCase().includes(q);
    const stock = p.paper_stock ?? 0;
    const matchesFilter = filter === "all" || stock < LOW_STOCK_THRESHOLD;
    return matchesSearch && matchesFilter;
  });

  const lowCount = papers.filter((p) => (p.paper_stock ?? 0) < LOW_STOCK_THRESHOLD).length;

  const handleAddPurchase = async () => {
    if (!addModal || !addQty.trim()) return;
    const qty = parseFloat(addQty);
    if (isNaN(qty) || qty <= 0) return;

    const newStock = (addModal.paper_stock ?? 0) + qty;
    await supabase
      .from("det_paper_stock_duplicate")
      .update({ paper_stock: newStock })
      .eq("paper_code", addModal.paper_code);

    setAddModal(null);
    setAddQty("");
    fetchPapers();
  };

  const getStockColor = (stock: number) => {
    if (stock <= 0) return { bg: "#FEF2F2", border: "#FECACA", text: "#EF4444" };
    if (stock < LOW_STOCK_THRESHOLD) return { bg: "#FFFBEB", border: "#FDE68A", text: "#D97706" };
    return { bg: "#ECFDF5", border: "#A7F3D0", text: "#059669" };
  };

  const renderPaper = ({ item }: { item: PaperRow }) => {
    const stock = item.paper_stock ?? 0;
    const acStock = item.ac_room_stock ?? 0;
    const sc = getStockColor(stock);

    return (
      <View style={s.card}>
        <Image
          source={{ uri: item.paper_url || PLACEHOLDER_IMG }}
          style={s.cardImg}
          resizeMode="cover"
        />
        <View style={s.cardBody}>
          <Text style={s.cardCode}>{item.paper_code}</Text>
          <Text style={s.cardName} numberOfLines={1}>{item.paper_name ?? "—"}</Text>
          {item.paper_gsm ? <Text style={s.cardGsm}>{item.paper_gsm} GSM</Text> : null}
        </View>
        <View style={s.stockCol}>
          <View style={[s.stockBadge, { backgroundColor: sc.bg, borderColor: sc.border }]}>
            <Text style={[s.stockVal, { color: sc.text }]}>{stock}</Text>
            <Text style={[s.stockUnit, { color: sc.text }]}>kg</Text>
          </View>
          {acStock > 0 && (
            <View style={s.acBadge}>
              <Text style={s.acLabel}>AC</Text>
              <Text style={s.acVal}>{acStock}</Text>
            </View>
          )}
        </View>
        <TouchableOpacity
          style={s.addBtn}
          onPress={() => { setAddModal(item); setAddQty(""); }}
          activeOpacity={0.7}
        >
          <Ionicons name="add-circle" size={28} color="#3B82F6" />
        </TouchableOpacity>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={[s.safe, s.center]} edges={["bottom"]}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      {/* ── search + filter ─────────────────── */}
      <View style={s.topBar}>
        <View style={s.searchWrap}>
          <Ionicons name="search" size={16} color="#94A3B8" />
          <TextInput
            style={s.searchInput}
            placeholder={t("Search paper code or name...", "पेपर कोड या नाम ढूंढें...")}
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={16} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={[s.filterBtn, filter === "low" && s.filterBtnActive]}
          onPress={() => setFilter((f) => (f === "all" ? "low" : "all"))}
        >
          <Ionicons
            name="warning"
            size={14}
            color={filter === "low" ? "#fff" : "#D97706"}
          />
          <Text style={[s.filterBtnText, filter === "low" && { color: "#fff" }]}>
            {t("Low", "कम")} ({lowCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* ── list ─────────────────────────────── */}
      <FlatList
        data={filtered}
        keyExtractor={(p) => p.paper_code}
        renderItem={renderPaper}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={s.center}>
            <Ionicons name="cube-outline" size={40} color="#CBD5E1" />
            <Text style={s.emptyText}>{t("No papers found", "कोई पेपर नहीं मिला")}</Text>
          </View>
        }
      />

      {/* ── add purchase modal ───────────────── */}
      <Modal visible={!!addModal} transparent animationType="slide" onRequestClose={() => setAddModal(null)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={s.modalBackdrop}>
              <Pressable style={{ flex: 1 }} onPress={() => setAddModal(null)} />
              <View style={s.modalSheet}>
                <View style={s.dragHandleRow}>
                  <View style={s.dragHandle} />
                </View>

                <View style={s.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.modalTitle}>{addModal?.paper_code}</Text>
                    <Text style={s.modalSub}>{addModal?.paper_name}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setAddModal(null)} style={s.closeBtn}>
                    <Ionicons name="close" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>

                <View style={s.modalBody}>
                  <View style={s.modalStockRow}>
                    <View style={s.modalStockBlock}>
                      <Text style={s.modalStockLabel}>{t("Current Stock", "अभी का स्टॉक")}</Text>
                      <Text style={s.modalStockVal}>{addModal?.paper_stock ?? 0} kg</Text>
                    </View>
                    <View style={s.modalStockBlock}>
                      <Text style={s.modalStockLabel}>{t("AC Room", "AC रूम")}</Text>
                      <Text style={s.modalStockVal}>{addModal?.ac_room_stock ?? 0} kg</Text>
                    </View>
                  </View>

                  <Text style={s.fieldLabel}>{t("Add Purchase Quantity (kg)", "खरीद का वज़न जोड़ें (kg)")}</Text>
                  <TextInput
                    style={s.input}
                    keyboardType="numeric"
                    placeholder={t("Enter weight in kg", "kg में वज़न डालें")}
                    placeholderTextColor="#94A3B8"
                    value={addQty}
                    onChangeText={setAddQty}
                    autoFocus
                  />

                  {addQty.trim().length > 0 && (
                    <Text style={s.newStockPreview}>
                      {t("New stock", "नया स्टॉक")}: {(addModal?.paper_stock ?? 0) + (parseFloat(addQty) || 0)} kg
                    </Text>
                  )}

                  <TouchableOpacity
                    style={[s.submitBtn, !addQty.trim() && s.submitBtnDisabled]}
                    disabled={!addQty.trim()}
                    onPress={handleAddPurchase}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="add-circle" size={20} color="#fff" />
                    <Text style={s.submitBtnText}>{t("Add Stock", "स्टॉक जोड़ें")}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 10, paddingVertical: 40 },
  emptyText: { fontSize: 14, fontWeight: "600", color: "#94A3B8" },

  topBar: {
    flexDirection: "row", gap: 8,
    paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0",
  },
  searchWrap: {
    flex: 1, flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#F1F5F9", borderRadius: 10, paddingHorizontal: 12, height: 40,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: "500", color: "#1E293B" },
  filterBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A",
  },
  filterBtnActive: { backgroundColor: "#D97706", borderColor: "#D97706" },
  filterBtnText: { fontSize: 11, fontWeight: "700", color: "#D97706" },

  list: { padding: 12, paddingBottom: 32 },

  card: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#fff", borderRadius: 10, padding: 10, marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  cardImg: {
    width: 36, height: 44, borderRadius: 4,
    backgroundColor: "#F1F5F9",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#CBD5E1",
  },
  cardBody: { flex: 1, marginLeft: 10 },
  cardCode: { fontSize: 12, fontWeight: "800", color: "#0F172A" },
  cardName: { fontSize: 9, fontWeight: "500", color: "#64748B", marginTop: 1, textTransform: "uppercase" },
  cardGsm: { fontSize: 8, fontWeight: "600", color: "#94A3B8", marginTop: 1 },

  stockCol: { alignItems: "center", gap: 3, marginRight: 4 },
  stockBadge: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1,
    flexDirection: "row", alignItems: "baseline", gap: 2,
  },
  stockVal: { fontSize: 13, fontWeight: "900" },
  stockUnit: { fontSize: 8, fontWeight: "600" },
  acBadge: {
    flexDirection: "row", gap: 3, alignItems: "center",
    backgroundColor: "#ECFDF5", paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3,
  },
  acLabel: { fontSize: 6, fontWeight: "800", color: "#059669" },
  acVal: { fontSize: 8, fontWeight: "700", color: "#059669" },

  addBtn: { padding: 4 },

  /* ── modal ───────────────────────────── */
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingBottom: Platform.OS === "ios" ? 34 : 16,
  },
  dragHandleRow: { alignItems: "center", paddingTop: 10, paddingBottom: 6 },
  dragHandle: { width: 36, height: 4, backgroundColor: "#CBD5E1", borderRadius: 2 },
  modalHeader: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 20, paddingVertical: 12,
    backgroundColor: "#0F172A", marginHorizontal: 16, borderRadius: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: "900", color: "#fff" },
  modalSub: { fontSize: 12, color: "#94A3B8", marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)", justifyContent: "center", alignItems: "center",
  },
  modalBody: { paddingHorizontal: 20, paddingTop: 16 },
  modalStockRow: { flexDirection: "row", gap: 12, marginBottom: 16 },
  modalStockBlock: {
    flex: 1, backgroundColor: "#F1F5F9", borderRadius: 10, padding: 12,
    alignItems: "center",
  },
  modalStockLabel: { fontSize: 9, fontWeight: "700", color: "#94A3B8", textTransform: "uppercase" },
  modalStockVal: { fontSize: 18, fontWeight: "900", color: "#0F172A", marginTop: 4 },
  fieldLabel: {
    fontSize: 12, fontWeight: "700", color: "#64748B",
    textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 6,
  },
  input: {
    backgroundColor: "#F1F5F9", borderRadius: 10, padding: 14,
    fontSize: 16, fontWeight: "600", color: "#0F172A", marginBottom: 8,
  },
  newStockPreview: {
    fontSize: 12, fontWeight: "700", color: "#10B981",
    textAlign: "center", marginBottom: 12,
  },
  submitBtn: {
    height: 48, borderRadius: 12, backgroundColor: "#3B82F6",
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6,
  },
  submitBtnDisabled: { backgroundColor: "#CBD5E1" },
  submitBtnText: { fontSize: 14, fontWeight: "900", color: "#fff", letterSpacing: 0.3 },
});
