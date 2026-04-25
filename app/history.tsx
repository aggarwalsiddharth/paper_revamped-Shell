import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";
import { useLang } from "../lib/i18n";

// ── types ────────────────────────────────────────────────────────
interface LogEntry {
  id: string;
  pi_number: string | null;
  paper_code: string;
  machine_id: string | null;
  sheets_cut: number | null;
  start_time: string | null;
  end_time: string | null;
  opening_weight: number | null;
  closing_weight: number | null;
  finish: string | null;
  consumption: number | null;
}

// ── helpers ──────────────────────────────────────────────────────
function getISTParts(): { y: number; m: number; d: number; h: number; min: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

function getISTDate(): Date {
  const { y, m, d, h, min } = getISTParts();
  const ist = new Date(y, m - 1, d);
  // Before 8:30 AM → previous production day
  if (h < 8 || (h === 8 && min < 30)) {
    ist.setDate(ist.getDate() - 1);
  }
  return ist;
}

function getCurrentShift(): "Day" | "Night" {
  const { h, min } = getISTParts();
  const mins = h * 60 + min;
  return mins >= 510 && mins < 1230 ? "Day" : "Night";
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ── screen ───────────────────────────────────────────────────────
export default function HistoryScreen() {
  const { t } = useLang();
  const [selectedDate, setSelectedDate] = useState(getISTDate);
  const [selectedShift, setSelectedShift] = useState<"All" | "Day" | "Night">("All");
  const [selectedMachine, setSelectedMachine] = useState<"All" | "4ft" | "6ft">("All");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    const dateStr = toISO(selectedDate);

    let query = supabase
      .from("paper_production_log")
      .select("id, pi_number, paper_code, machine_id, sheets_cut, start_time, end_time, opening_weight, closing_weight, finish, consumption")
      .eq("production_date", dateStr)
      .not("end_time", "is", null)
      .order("end_time", { ascending: false });

    if (selectedMachine !== "All") {
      query = query.eq("machine_id", selectedMachine);
    }

    const { data, error } = await query;
    setLogs((data as LogEntry[]) ?? []);
    setLoading(false);
  }, [selectedDate, selectedMachine]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const changeDate = (delta: number) => {
    setSelectedDate((d) => {
      const n = new Date(d);
      n.setDate(n.getDate() + delta);
      return n;
    });
  };

  // ── shift summary ────────────────────────────────────────────
  const ft4Total = logs.filter((l) => l.machine_id === "4ft").reduce((s, l) => s + (l.sheets_cut ?? 0), 0);
  const ft6Total = logs.filter((l) => l.machine_id === "6ft").reduce((s, l) => s + (l.sheets_cut ?? 0), 0);
  const grandTotal = ft4Total + ft6Total;

  // ── render log entry ─────────────────────────────────────────
  const renderLog = ({ item }: { item: LogEntry }) => {
    const mc = item.machine_id === "4ft" ? "#3B82F6" : "#10B981";
    const mcLight = item.machine_id === "4ft" ? "#EFF6FF" : "#ECFDF5";
    const mcBorder = item.machine_id === "4ft" ? "#BFDBFE" : "#A7F3D0";
    const time = item.end_time
      ? new Date(item.end_time).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
      : "--";
    const finish = item.finish ?? "";

    return (
      <View style={[s.logRow, { borderLeftColor: mc, borderLeftWidth: 3 }]}>
        <View style={s.logLeft}>
          <View style={s.logTopRow}>
            <Text style={s.logPaperCode}>{item.paper_code}</Text>
            {finish ? (
              <View style={s.logFinishBadge}>
                <Text style={s.logFinishText}>{finish}</Text>
              </View>
            ) : null}
            <View style={[s.logMachineBadge, { backgroundColor: mcLight, borderColor: mcBorder }]}>
              <Text style={[s.logMachineText, { color: mc }]}>{item.machine_id}</Text>
            </View>
          </View>
          <Text style={s.logMeta}>
            {item.pi_number ?? t("Stock", "स्टॉक")} · {time}
            {item.consumption ? ` · ${item.consumption} ${t("kg used", "kg लगा")}` : ""}
          </Text>
        </View>
        <View style={s.logRight}>
          <Text style={s.logQty}>{item.sheets_cut ?? 0}</Text>
          <Text style={s.logQtyLabel}>{t("sheets", "शीट")}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      {/* ── filters ──────────────────────────── */}
      <View style={s.filterBar}>
        {/* Date nav */}
        <View style={s.dateRow}>
          <TouchableOpacity onPress={() => changeDate(-1)} style={s.dateBtn}>
            <Ionicons name="chevron-back" size={18} color="#fff" />
          </TouchableOpacity>
          <Text style={s.dateText}>{fmtDate(selectedDate)}</Text>
          <TouchableOpacity onPress={() => changeDate(1)} style={s.dateBtn}>
            <Ionicons name="chevron-forward" size={18} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Machine filter */}
        <View style={s.segRow}>
          {(["All", "4ft", "6ft"] as const).map((m) => (
            <TouchableOpacity
              key={m}
              style={[s.segBtn, selectedMachine === m && s.segBtnActive]}
              onPress={() => setSelectedMachine(m)}
            >
              <Text style={[s.segText, selectedMachine === m && s.segTextActive]}>{m === "All" ? t("All", "सब") : m}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* ── summary strip ────────────────────── */}
      <View style={s.summaryBar}>
        <View style={s.summaryChip}>
          <View style={[s.summaryDot, { backgroundColor: "#3B82F6" }]} />
          <Text style={s.summaryLabel}>4ft</Text>
          <Text style={s.summaryVal}>{ft4Total}</Text>
        </View>
        <View style={s.summaryChip}>
          <View style={[s.summaryDot, { backgroundColor: "#10B981" }]} />
          <Text style={s.summaryLabel}>6ft</Text>
          <Text style={s.summaryVal}>{ft6Total}</Text>
        </View>
        <View style={[s.summaryChip, { backgroundColor: "#0F172A" }]}>
          <Text style={[s.summaryLabel, { color: "#94A3B8" }]}>{t("Total", "कुल")}</Text>
          <Text style={[s.summaryVal, { color: "#fff" }]}>{grandTotal}</Text>
        </View>
      </View>

      {/* ── list ─────────────────────────────── */}
      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : logs.length === 0 ? (
        <View style={s.center}>
          <Ionicons name="document-text-outline" size={40} color="#CBD5E1" />
          <Text style={s.emptyText}>{t("No production logs for this date", "इस तारीख का कोई काम नहीं")}</Text>
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(l) => l.id}
          renderItem={renderLog}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

// ── styles ────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 10 },
  emptyText: { fontSize: 14, fontWeight: "600", color: "#94A3B8" },

  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#0F172A",
  },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dateBtn: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    justifyContent: "center", alignItems: "center",
  },
  dateText: { fontSize: 14, fontWeight: "800", color: "#fff" },
  segRow: { flexDirection: "row", gap: 4, backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 8, padding: 3 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  segBtnActive: { backgroundColor: "#fff" },
  segText: { fontSize: 11, fontWeight: "700", color: "#94A3B8" },
  segTextActive: { color: "#0F172A" },

  summaryBar: {
    flexDirection: "row", gap: 8,
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0",
  },
  summaryChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#F1F5F9", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
  },
  summaryDot: { width: 8, height: 8, borderRadius: 4 },
  summaryLabel: { fontSize: 11, fontWeight: "600", color: "#64748B" },
  summaryVal: { fontSize: 14, fontWeight: "900", color: "#0F172A" },

  list: { padding: 12, paddingBottom: 32 },

  logRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#fff", borderRadius: 10,
    padding: 12, marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  logLeft: { flex: 1 },
  logTopRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  logPaperCode: { fontSize: 13, fontWeight: "800", color: "#0F172A" },
  logFinishBadge: {
    backgroundColor: "#F1F5F9", paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3,
  },
  logFinishText: { fontSize: 8, fontWeight: "700", color: "#64748B" },
  logMachineBadge: {
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1,
  },
  logMachineText: { fontSize: 8, fontWeight: "900" },
  logMeta: { fontSize: 10, fontWeight: "500", color: "#94A3B8", marginTop: 3 },
  logRight: { alignItems: "center", marginLeft: 12 },
  logQty: { fontSize: 18, fontWeight: "900", color: "#0F172A" },
  logQtyLabel: { fontSize: 8, fontWeight: "600", color: "#94A3B8" },
});
