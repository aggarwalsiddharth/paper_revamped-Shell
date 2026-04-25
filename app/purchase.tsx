import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { useLang } from "../lib/i18n";

const PLACEHOLDER_IMG = "https://placehold.co/60x60/eee/ccc?text=P";

// ── types ────────────────────────────────────────────────────────
interface PurchaseEntry {
  id: number;
  date_of_entry: string;
  supplier_name: string;
  vehicle_number: string;
  invoice_number: string;
  net_weight: number | null;
  status: string;
}

interface PaperOption {
  paper_code: string;
  paper_name: string;
  paper_url: string | null;
  paper_gsm: number | null;
  paper_stock: number | null;
}

interface LineItem {
  key: string;
  paper: PaperOption | null;
  weight: string;
  gsm: string;
  match: boolean;
  discrepancy: string;
  searchQuery: string;
  showSearch: boolean;
}

function newLine(): LineItem {
  return {
    key: Date.now().toString() + Math.random().toString(36).slice(2),
    paper: null,
    weight: "",
    gsm: "",
    match: true,
    discrepancy: "",
    searchQuery: "",
    showSearch: false,
  };
}

// ── screen ───────────────────────────────────────────────────────
export default function PurchaseScreen() {
  const { t } = useLang();
  const [entries, setEntries] = useState<PurchaseEntry[]>([]);
  const [papers, setPapers] = useState<PaperOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedEntry, setSelectedEntry] = useState<PurchaseEntry | null>(null);
  const [lines, setLines] = useState<LineItem[]>([newLine()]);
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().split("T")[0];

    const [entriesRes, papersRes] = await Promise.all([
      supabase.from("purchase_entry")
        .select("id, date_of_entry, supplier_name, vehicle_number, invoice_number, net_weight, status")
        .eq("category", "Paper")
        .gte("date_of_entry", twoDaysAgo)
        .order("created_at", { ascending: false }),
      supabase.from("det_paper_stock_duplicate")
        .select("paper_code, paper_name, paper_url, paper_gsm, paper_stock")
        .order("paper_code"),
    ]);

    setEntries((entriesRes.data as PurchaseEntry[]) ?? []);
    setPapers((papersRes.data as PaperOption[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, []);

  // ── line item helpers ────────────────────────────────────────
  const updateLine = (key: string, updates: Partial<LineItem>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...updates } : l)));
  };

  const removeLine = (key: string) => {
    setLines((prev) => {
      const next = prev.filter((l) => l.key !== key);
      return next.length === 0 ? [newLine()] : next;
    });
  };

  const addLine = () => setLines((prev) => [...prev, newLine()]);

  const getFilteredPapers = (query: string) => {
    if (!query) return [];
    const q = query.toLowerCase();
    return papers
      .filter((p) => p.paper_code.toLowerCase().includes(q) || (p.paper_name ?? "").toLowerCase().includes(q))
      .slice(0, 8);
  };

  // ── save ─────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!selectedEntry) return;
    const validLines = lines.filter((l) => l.paper && l.weight.trim());
    if (validLines.length === 0) {
      Alert.alert(t("Add at least one item with weight", "कम से कम एक आइटम का वज़न डालें"));
      return;
    }

    setSaving(true);

    const inserts = validLines.map((l) => ({
      purchase_entry_id: selectedEntry.id,
      paper_code: l.paper!.paper_code,
      weight_kg: parseFloat(l.weight),
      received_gsm: l.gsm.trim() ? parseFloat(l.gsm) : null,
      confirmed_match: l.match,
      discrepancy_type: l.match ? null : (l.discrepancy || "other"),
      discrepancy_notes: l.match ? null : l.discrepancy || null,
    }));

    const { error } = await supabase.from("paper_purchases").insert(inserts);
    if (error) {
      Alert.alert(t("Error", "गलती"), error.message);
      setSaving(false);
      return;
    }

    // Update paper stock for each item
    for (const l of validLines) {
      const wt = parseFloat(l.weight);
      if (wt > 0 && l.paper) {
        const newStock = (l.paper.paper_stock ?? 0) + wt;
        await supabase.from("det_paper_stock_duplicate")
          .update({ paper_stock: newStock })
          .eq("paper_code", l.paper.paper_code);
      }
    }

    setSaving(false);
    Alert.alert(t("Saved", "सेव हो गया"), `${validLines.length} ${t("item(s) recorded", "आइटम दर्ज हुए")}`);
    setSelectedEntry(null);
    setLines([newLine()]);
    fetchData();
  };

  // ── render: entry selector ───────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={[st.safe, st.center]} edges={["bottom"]}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </SafeAreaView>
    );
  }

  if (!selectedEntry) {
    return (
      <SafeAreaView style={st.safe} edges={["bottom"]}>
        <View style={st.header}>
          <Text style={st.headerTitle}>{t("Select Purchase Entry", "खरीद का एंट्री चुनें")}</Text>
          <Text style={st.headerSub}>{t("Paper entries from last 2 days", "पिछले 2 दिन की पेपर एंट्री")}</Text>
        </View>

        {entries.length === 0 ? (
          <View style={st.center}>
            <Ionicons name="document-text-outline" size={48} color="#CBD5E1" />
            <Text style={st.emptyText}>{t("No paper entries in last 2 days", "पिछले 2 दिन में कोई पेपर एंट्री नहीं")}</Text>
          </View>
        ) : (
          <FlatList
            data={entries}
            keyExtractor={(e) => e.id.toString()}
            contentContainerStyle={st.listPad}
            renderItem={({ item }) => {
              const dateStr = new Date(item.date_of_entry).toLocaleDateString("en-IN", {
                day: "2-digit", month: "short",
              });
              return (
                <TouchableOpacity
                  style={st.entryCard}
                  onPress={() => { setSelectedEntry(item); setLines([newLine()]); }}
                  activeOpacity={0.7}
                >
                  <View style={st.entryIcon}>
                    <Ionicons name="document-text" size={20} color="#3B82F6" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.entrySupplier}>{item.supplier_name}</Text>
                    <Text style={st.entryMeta}>
                      {item.vehicle_number} · {t("Inv", "बिल")}: {item.invoice_number}
                    </Text>
                  </View>
                  <View style={st.entryRight}>
                    <Text style={st.entryWeight}>{item.net_weight ?? "—"} kg</Text>
                    <Text style={st.entryDate}>{dateStr}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
                </TouchableOpacity>
              );
            }}
          />
        )}
      </SafeAreaView>
    );
  }

  // ── render: table form ───────────────────────────────────────
  return (
    <SafeAreaView style={st.safe} edges={["bottom"]}>
      {/* Entry header */}
      <View style={st.entryHeader}>
        <TouchableOpacity onPress={() => setSelectedEntry(null)} style={st.backBtn}>
          <Ionicons name="arrow-back" size={18} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={st.entryHeaderTitle}>{selectedEntry.supplier_name}</Text>
          <Text style={st.entryHeaderSub}>
            {selectedEntry.vehicle_number} · {t("Inv", "बिल")}: {selectedEntry.invoice_number} · {selectedEntry.net_weight} kg
          </Text>
        </View>
      </View>

      {/* Table header */}
      <View style={st.tableHead}>
        <Text style={[st.th, { flex: 2 }]}>{t("Paper", "पेपर")}</Text>
        <Text style={[st.th, { width: 70 }]}>{t("Weight", "वज़न")}</Text>
        <Text style={[st.th, { width: 55 }]}>GSM</Text>
        <Text style={[st.th, { width: 40 }]}>{t("OK?", "सही?")}</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* Rows */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={st.listPad} keyboardShouldPersistTaps="handled">
        {lines.map((line, idx) => (
          <View key={line.key} style={st.row}>
            {/* Paper cell */}
            <View style={{ flex: 2 }}>
              {line.paper ? (
                <TouchableOpacity
                  style={st.paperCell}
                  onPress={() => updateLine(line.key, { paper: null, searchQuery: "", showSearch: false })}
                  activeOpacity={0.7}
                >
                  <Image source={{ uri: line.paper.paper_url || PLACEHOLDER_IMG }} style={st.paperThumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.paperCellCode} numberOfLines={1}>{line.paper.paper_code}</Text>
                    <Text style={st.paperCellName} numberOfLines={1}>{line.paper.paper_name}</Text>
                  </View>
                </TouchableOpacity>
              ) : (
                <View>
                  <TextInput
                    style={st.cellInput}
                    placeholder={t("Search paper...", "पेपर ढूंढें...")}
                    placeholderTextColor="#94A3B8"
                    value={line.searchQuery}
                    onChangeText={(t) => updateLine(line.key, { searchQuery: t, showSearch: t.length > 0 })}
                    onFocus={() => updateLine(line.key, { showSearch: line.searchQuery.length > 0 })}
                  />
                  {line.showSearch && (
                    <View style={st.dropdown}>
                      {getFilteredPapers(line.searchQuery).map((p) => (
                        <TouchableOpacity
                          key={p.paper_code}
                          style={st.dropdownItem}
                          onPress={() => updateLine(line.key, {
                            paper: p,
                            searchQuery: "",
                            showSearch: false,
                            gsm: p.paper_gsm?.toString() ?? "",
                          })}
                        >
                          <Image source={{ uri: p.paper_url || PLACEHOLDER_IMG }} style={st.dropdownImg} />
                          <View style={{ flex: 1 }}>
                            <Text style={st.dropdownCode}>{p.paper_code}</Text>
                            <Text style={st.dropdownName} numberOfLines={1}>{p.paper_name}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Weight */}
            <TextInput
              style={[st.cellInput, { width: 70 }]}
              keyboardType="numeric"
              placeholder="kg"
              placeholderTextColor="#CBD5E1"
              value={line.weight}
              onChangeText={(t) => updateLine(line.key, { weight: t })}
            />

            {/* GSM */}
            <TextInput
              style={[st.cellInput, { width: 55 }]}
              keyboardType="numeric"
              placeholder="gsm"
              placeholderTextColor="#CBD5E1"
              value={line.gsm}
              onChangeText={(t) => updateLine(line.key, { gsm: t })}
            />

            {/* Match toggle */}
            <TouchableOpacity
              style={[st.matchBtn, line.match ? st.matchOk : st.matchBad]}
              onPress={() => updateLine(line.key, { match: !line.match })}
            >
              <Ionicons
                name={line.match ? "checkmark" : "close"}
                size={16}
                color={line.match ? "#10B981" : "#EF4444"}
              />
            </TouchableOpacity>

            {/* Remove */}
            <TouchableOpacity onPress={() => removeLine(line.key)} style={st.removeBtn}>
              <Ionicons name="trash-outline" size={16} color="#CBD5E1" />
            </TouchableOpacity>
          </View>
        ))}

        {/* Add row */}
        <TouchableOpacity style={st.addRowBtn} onPress={addLine} activeOpacity={0.7}>
          <Ionicons name="add-circle-outline" size={18} color="#3B82F6" />
          <Text style={st.addRowText}>{t("Add Row", "और जोड़ें")}</Text>
        </TouchableOpacity>

        {/* Summary */}
        <View style={st.summaryBar}>
          <Text style={st.summaryLabel}>
            {lines.filter((l) => l.paper && l.weight.trim()).length} {t("items", "आइटम")} ·{" "}
            {lines.reduce((s, l) => s + (parseFloat(l.weight) || 0), 0)} kg {t("total", "कुल")}
          </Text>
          {lines.some((l) => !l.match) && (
            <View style={st.issueCount}>
              <Ionicons name="warning" size={12} color="#EF4444" />
              <Text style={st.issueCountText}>
                {lines.filter((l) => !l.match).length} {t("issue(s)", "गलती")}
              </Text>
            </View>
          )}
        </View>

        {/* Save */}
        <TouchableOpacity
          style={[st.saveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.7}
        >
          <Ionicons name="checkmark-circle" size={20} color="#fff" />
          <Text style={st.saveBtnText}>{saving ? t("Saving...", "सेव हो रहा...") : t("Save All Items", "सब सेव करें")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── styles ────────────────────────────────────────────────────────
const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 10 },
  emptyText: { fontSize: 14, fontWeight: "600", color: "#94A3B8" },
  listPad: { padding: 12, paddingBottom: 32 },

  /* ── entry selector ───────────────────── */
  header: {
    paddingHorizontal: 20, paddingVertical: 14, backgroundColor: "#0F172A",
  },
  headerTitle: { fontSize: 16, fontWeight: "800", color: "#fff" },
  headerSub: { fontSize: 11, fontWeight: "500", color: "#94A3B8", marginTop: 2 },
  entryCard: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  entryIcon: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: "#EFF6FF", justifyContent: "center", alignItems: "center",
  },
  entrySupplier: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  entryMeta: { fontSize: 10, fontWeight: "500", color: "#94A3B8", marginTop: 2 },
  entryRight: { alignItems: "flex-end", marginRight: 4 },
  entryWeight: { fontSize: 13, fontWeight: "900", color: "#0F172A" },
  entryDate: { fontSize: 9, fontWeight: "600", color: "#94A3B8", marginTop: 2 },

  /* ── form header ──────────────────────── */
  entryHeader: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 16, paddingVertical: 10, backgroundColor: "#0F172A",
  },
  backBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)", justifyContent: "center", alignItems: "center",
  },
  entryHeaderTitle: { fontSize: 14, fontWeight: "800", color: "#fff" },
  entryHeaderSub: { fontSize: 10, fontWeight: "500", color: "#94A3B8", marginTop: 1 },

  /* ── table ────────────────────────────── */
  tableHead: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: "#F1F5F9",
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#CBD5E1",
  },
  th: {
    fontSize: 8, fontWeight: "700", color: "#94A3B8",
    textTransform: "uppercase", letterSpacing: 0.3,
  },

  row: {
    flexDirection: "row", alignItems: "flex-start", gap: 6,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0",
  },

  /* ── paper cell ───────────────────────── */
  paperCell: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#F1F5F9", borderRadius: 8, padding: 6,
  },
  paperThumb: {
    width: 24, height: 30, borderRadius: 3,
    backgroundColor: "#E2E8F0",
  },
  paperCellCode: { fontSize: 10, fontWeight: "800", color: "#0F172A" },
  paperCellName: { fontSize: 7, fontWeight: "500", color: "#64748B", textTransform: "uppercase" },

  cellInput: {
    backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0",
    borderRadius: 6, paddingHorizontal: 8, paddingVertical: 8,
    fontSize: 13, fontWeight: "600", color: "#0F172A",
  },

  /* ── dropdown ─────────────────────────── */
  dropdown: {
    backgroundColor: "#fff", borderWidth: 1, borderColor: "#E2E8F0",
    borderRadius: 8, marginTop: 4, maxHeight: 200,
    elevation: 4, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 8,
    zIndex: 10,
  },
  dropdownItem: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 8, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#F1F5F9",
  },
  dropdownImg: { width: 24, height: 30, borderRadius: 3, backgroundColor: "#F1F5F9" },
  dropdownCode: { fontSize: 11, fontWeight: "800", color: "#0F172A" },
  dropdownName: { fontSize: 8, fontWeight: "500", color: "#64748B", textTransform: "uppercase" },

  /* ── match toggle ─────────────────────── */
  matchBtn: {
    width: 34, height: 34, borderRadius: 8,
    justifyContent: "center", alignItems: "center",
    borderWidth: 1.5,
  },
  matchOk: { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" },
  matchBad: { backgroundColor: "#FEF2F2", borderColor: "#FECACA" },

  removeBtn: { width: 30, justifyContent: "center", alignItems: "center", paddingTop: 8 },

  /* ── add row ──────────────────────────── */
  addRowBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    paddingVertical: 10, marginTop: 4,
    borderWidth: 1.5, borderColor: "#BFDBFE", borderStyle: "dashed",
    borderRadius: 10, backgroundColor: "#EFF6FF",
  },
  addRowText: { fontSize: 12, fontWeight: "700", color: "#3B82F6" },

  /* ── summary + save ───────────────────── */
  summaryBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginTop: 12, paddingVertical: 8,
  },
  summaryLabel: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  issueCount: { flexDirection: "row", alignItems: "center", gap: 4 },
  issueCountText: { fontSize: 11, fontWeight: "700", color: "#EF4444" },
  saveBtn: {
    height: 52, borderRadius: 12, backgroundColor: "#10B981",
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6,
    marginTop: 8, marginBottom: 16,
  },
  saveBtnText: { fontSize: 15, fontWeight: "900", color: "#fff", letterSpacing: 0.3 },
});
