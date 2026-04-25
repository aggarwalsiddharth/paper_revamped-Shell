import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  LayoutAnimation,
  Image,
  TextInput,
  Alert,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "../constants/theme";
import {
  Order,
  PaperItem,
  PaperGroup,
  MachineName,
  DisplayStatus,
  PIDataRow,
  PIItemRow,
  PaperStockRow,
  ProductionLogRow,
  buildOrders,
} from "../constants/mockData";
import { supabase } from "../lib/supabase";
import { getCurrentShift, getProductionDate } from "../lib/shift";
import StartProductionSheet from "../components/StartProductionSheet";
import CloseProductionSheet from "../components/CloseProductionSheet";
import RemarkBar from "../components/RemarkBar";
import LangToggle from "../components/LangToggle";
import { useLang } from "../lib/i18n";

const PLACEHOLDER_IMG = "https://placehold.co/100x100/eee/ccc?text=Paper";

// ── helpers ──────────────────────────────────────────────────────
function getMachineStatus(
  orders: Order[],
  machine: MachineName
): { busy: boolean; paperCode?: string } {
  for (const o of orders) {
    for (const p of o.papers) {
      if (p.status === "in_progress" && p.machine === machine) {
        return { busy: true, paperCode: p.paperCode };
      }
    }
  }
  return { busy: false };
}

function getBusyMachines(orders: Order[]): Set<MachineName> {
  const busy = new Set<MachineName>();
  for (const o of orders) {
    for (const p of o.papers) {
      if (p.status === "in_progress" && p.machine) {
        busy.add(p.machine);
      }
    }
  }
  return busy;
}

function bothMachinesBusy(orders: Order[]): boolean {
  return (
    getMachineStatus(orders, "4ft").busy &&
    getMachineStatus(orders, "6ft").busy
  );
}

function getOrderProgress(order: Order) {
  const totalQty = order.papers.reduce((s, p) => s + p.sheetsRequested, 0);
  const producedQty = order.papers.reduce((s, p) => s + p.sheetsProduced, 0);
  const pct = totalQty > 0 ? Math.min((producedQty / totalQty) * 100, 100) : 0;
  const isAllDone = order.papers.length > 0 && order.papers.every((p) => p.status === "done");
  const hasProgress = producedQty > 0;
  const hasRunning = order.papers.some((p) => p.status === "in_progress");
  const runningMachine = order.papers.find((p) => p.status === "in_progress")?.machine;
  return { totalQty, producedQty, pct, isAllDone, hasProgress, hasRunning, runningMachine };
}

// ── main ─────────────────────────────────────────────────────────
export default function MainScreen() {
  const { t } = useLang();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [stockSearch, setStockSearch] = useState("");
  const [allPapers, setAllPapers] = useState<PaperStockRow[]>([]);
  const [stockLogs, setStockLogs] = useState<ProductionLogRow[]>([]);
  const [activeStockPaper, setActiveStockPaper] = useState<PaperItem | null>(null);
  const [startPaper, setStartPaper] = useState<{
    paper: PaperItem;
    orderNumber: string;
  } | null>(null);
  const [closePaper, setClosePaper] = useState<{
    paper: PaperItem;
    orderNumber: string;
  } | null>(null);

  const toggleExpand = useCallback((groupKey: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }, []);

  // ── fetch data ───────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    try {
      setError(null);

      // 1. Get orders with status = Production AND paper_production_status = Production
      const { data: piData, error: piErr } = await supabase
        .from("pi_data")
        .select('pi_number, "party_name_&_address", is_urgent')
        .eq("status", "Production")
        .eq("paper_production_status", "Production");

      if (piErr) throw piErr;
      if (!piData || piData.length === 0) {
        setOrders([]);
        setLoading(false);
        return;
      }

      const piNumbers = piData.map((p: PIDataRow) => p.pi_number);

      // 2. Fetch pi_items, paper stock, order logs, and stock logs in parallel
      const today = getProductionDate();
      const [itemsRes, stockRes, logsRes, stockLogsRes] = await Promise.all([
        supabase.from("pi_items")
          .select("id, pi_number, paper1_code, paper2_code, quantity, finish, size, thickness, board_category, grade, remark, remark_audio_url")
          .in("pi_number", piNumbers),
        supabase.from("det_paper_stock_duplicate")
          .select("paper_code, paper_name, paper_gsm, paper_stock, ac_room_stock, paper_url"),
        supabase.from("paper_production_log")
          .select("*")
          .in("pi_number", piNumbers)
          .order("created_at", { ascending: false }),
        supabase.from("paper_production_log")
          .select("*")
          .is("pi_number", null)
          .eq("production_date", today)
          .order("created_at", { ascending: false }),
      ]);

      if (itemsRes.error) throw itemsRes.error;
      if (stockRes.error) throw stockRes.error;

      setAllPapers((stockRes.data ?? []) as PaperStockRow[]);
      setStockLogs((stockLogsRes.data ?? []) as ProductionLogRow[]);

      const builtOrders = buildOrders(
        piData as PIDataRow[],
        (itemsRes.data ?? []) as PIItemRow[],
        (stockRes.data ?? []) as PaperStockRow[],
        (logsRes.data ?? []) as ProductionLogRow[]
      );

      setOrders(builtOrders);
      if (builtOrders.length > 0 && !builtOrders.find((o) => o.id === selectedOrderId)) {
        setSelectedOrderId(builtOrders[0].id);
      }
    } catch (err: any) {
      setError(err.message ?? "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  }, [selectedOrderId]);

  useEffect(() => {
    fetchData();
  }, []);

  const router = useRouter();
  const isHome = selectedOrderId === "__HOME__";
  // Sort: urgent first, then by order
  const sortedOrders = [...orders].sort((a, b) => {
    if (a.urgent && !b.urgent) return -1;
    if (!a.urgent && b.urgent) return 1;
    return 0;
  });
  const isStock = selectedOrderId === "__STOCK__";
  const selectedOrder = isHome || isStock ? null : (orders.find((o) => o.id === selectedOrderId) ?? orders[0]);
  const m4 = getMachineStatus(orders, "4ft");
  const m6 = getMachineStatus(orders, "6ft");

  // Shift stats for home view
  const shiftTotals = orders.reduce(
    (acc, o) => {
      for (const p of o.papers) {
        acc.totalSheets += p.sheetsRequested;
        acc.producedSheets += p.sheetsProduced;
      }
      acc.totalPapers += o.papers.length;
      acc.donePapers += o.papers.filter((p) => p.status === "done").length;
      return acc;
    },
    { totalSheets: 0, producedSheets: 0, totalPapers: 0, donePapers: 0 }
  );

  // ── handlers ─────────────────────────────────────────────────
  const handlePaperTap = useCallback(
    (paper: PaperItem, orderNumber: string) => {
      if (paper.status === "done") return;
      if (paper.status === "in_progress") {
        setClosePaper({ paper, orderNumber });
        return;
      }
      if (bothMachinesBusy(orders)) return;
      setStartPaper({ paper, orderNumber });
    },
    [orders]
  );

  const handleStart = useCallback(
    (paperId: string, machine: MachineName, openingWeight: number, openingImgUrl: string | null) => {
      const now = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => ({
          ...o,
          papers: o.papers.map((p) =>
            p.id === paperId
              ? { ...p, status: "in_progress" as DisplayStatus, machine, startTime: now, openingWeight }
              : p
          ),
          paperGroups: o.paperGroups.map((g) => ({
            ...g,
            items: g.items.map((p) =>
              p.id === paperId
                ? { ...p, status: "in_progress" as DisplayStatus, machine, startTime: now, openingWeight }
                : p
            ),
          })),
        }))
      );

      // Write to paper_production_log (stock entries: find paper in allPapers if not in orders)
      const paper = orders.flatMap((o) => o.papers).find((p) => p.id === paperId);
      const isStock = paperId.startsWith("stock-");
      const stockPaperCode = isStock ? paperId.replace("stock-", "") : null;
      const codeToLog = paper?.paperCode ?? stockPaperCode;
      const finishToLog = paper?.finish ?? (isStock ? "STOCK" : null);

      if (isStock && stockPaperCode) {
        const stockMeta = allPapers.find((p) => p.paper_code === stockPaperCode);
        setActiveStockPaper({
          id: paperId,
          paperCode: stockPaperCode,
          paperName: stockMeta?.paper_name ?? stockPaperCode,
          gsm: stockMeta?.paper_gsm ?? 0,
          finish: "STOCK",
          sheetsRequested: 0,
          sheetsProduced: 0,
          sheetsRemaining: 0,
          status: "in_progress",
          orderId: "",
          isBSL: false,
          sourceItemIds: [],
          remark: null,
          remarkAudioUrl: null,
          size: "8X4",
          machine,
          startTime: now,
          openingWeight,
        });
      }

      if (codeToLog) {
        supabase.from("paper_production_log").insert({
          paper_code: codeToLog,
          pi_number: isStock ? null : paper?.orderId,
          finish: finishToLog,
          machine_id: machine,
          opening_weight: openingWeight,
          opening_weight_img: openingImgUrl,
          start_time: now,
          shift: getCurrentShift(),
          production_date: getProductionDate(),
        }).then(({ error }) => {
          if (error) console.error("[start] insert error:", error);
        });
      }
    },
    [orders, allPapers]
  );

  const handleCompleteMulti = useCallback(
    (
      allocations: { paperId: string; qtyProduced: number }[],
      closingWeight: number,
      remarks: string,
      closingImgUrl: string | null,
      paperGsm: number | null,
      wastage: number | null
    ) => {
      const allocMap = new Map(allocations.map((a) => [a.paperId, a.qtyProduced]));
      const updatePaper = (p: PaperItem): PaperItem => {
        const qty = allocMap.get(p.id);
        if (qty === undefined) return p;
        const newProduced = p.sheetsProduced + qty;
        const newRemaining = Math.max(0, p.sheetsRequested - newProduced);
        const isDone = newRemaining <= 0;
        return {
          ...p,
          sheetsProduced: newProduced,
          sheetsRemaining: newRemaining,
          status: (isDone ? "done" : qty > 0 ? "partial" : p.status) as DisplayStatus,
          // Clear machine/start only on the item that was actually running
          machine: p.status === "in_progress" ? undefined : p.machine,
          startTime: p.status === "in_progress" ? undefined : p.startTime,
          openingWeight: p.status === "in_progress" ? undefined : p.openingWeight,
        };
      };
      setOrders((prev) =>
        prev.map((o) => ({
          ...o,
          papers: o.papers.map(updatePaper),
          paperGroups: o.paperGroups.map((g) => ({
            ...g,
            items: g.items.map(updatePaper),
          })),
        }))
      );

      // Find the running paper to get its details (check stock paper first)
      const allocIds = new Set(allocations.map((a) => a.paperId));
      const runningPaper =
        (activeStockPaper && allocIds.has(activeStockPaper.id) ? activeStockPaper : null) ??
        orders.flatMap((o) => o.papers).find((p) => p.status === "in_progress" && allocIds.has(p.id));
      if (runningPaper) {
        const consumption = (runningPaper.openingWeight ?? 0) - closingWeight;
        const totalSheets = allocations.reduce((s, a) => s + a.qtyProduced, 0);

        // Update production log with closing data
        const updateQuery = supabase.from("paper_production_log")
          .update({
            closing_weight: closingWeight,
            consumption: Math.max(0, consumption),
            closing_weight_img: closingImgUrl,
            sheets_cut: totalSheets,
            paper_gsm: paperGsm,
            wastage,
            end_time: new Date().toISOString(),
            remarks: remarks || null,
          })
          .eq("paper_code", runningPaper.paperCode)
          .eq("machine_id", runningPaper.machine!)
          .is("end_time", null);
        // Refresh stock logs after close, and clear active stock paper
        updateQuery.then(({ error }) => {
          if (error) console.error("[close] update error:", error);
          if (runningPaper === activeStockPaper) {
            setActiveStockPaper(null);
            fetchData();
          }
        });

        // Deduct consumption from paper stock
        if (consumption > 0) {
          supabase.rpc("deduct_paper_stock", {
            p_paper_code: runningPaper.paperCode,
            p_amount: consumption,
          }).then(({ error }) => {
            // Fallback: manual deduct if RPC doesn't exist
            if (error) {
              supabase.from("det_paper_stock_duplicate")
                .select("paper_stock")
                .eq("paper_code", runningPaper.paperCode)
                .single()
                .then(({ data }) => {
                  if (data) {
                    const newStock = Math.max(0, (data.paper_stock ?? 0) - consumption);
                    supabase.from("det_paper_stock_duplicate")
                      .update({ paper_stock: newStock })
                      .eq("paper_code", runningPaper.paperCode)
                      .then(({ error }) => {
                        if (error) console.error("[stock] update error:", error);
                      });
                  }
                });
            }
          });
        }
      }
    },
    [orders, activeStockPaper, fetchData]
  );

  const toggleUrgent = useCallback((orderId: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, urgent: !o.urgent } : o))
    );
  }, []);

  const handleMarkComplete = useCallback((order: Order) => {
    Alert.alert(
      t("Mark Complete", "पूरा करें"),
      t(`Complete paper production for ${order.orderNumber}?`, `${order.orderNumber} का पेपर का काम पूरा करें?`),
      [
        { text: t("No", "नहीं"), style: "cancel" },
        {
          text: t("Yes, Complete", "हाँ, पूरा"),
          onPress: async () => {
            await supabase
              .from("pi_data")
              .update({ paper_production_status: "Complete" })
              .eq("pi_number", order.orderNumber);
            setOrders((prev) => prev.filter((o) => o.id !== order.id));
            setSelectedOrderId("__HOME__");
            Alert.alert(t("Done!", "हो गया!"), t(`${order.orderNumber} is complete`, `${order.orderNumber} पूरा हो गया`));
          },
        },
      ]
    );
  }, [t]);

  // ── render: table row for a paper item ───────────────────────
  const renderItemRow = (
    item: PaperItem,
    group: PaperGroup,
    idx: number,
    isFirstInGroup: boolean,
    isLastInGroup: boolean
  ) => {
    const isDone = item.status === "done";
    const isRunning = item.status === "in_progress";
    const isPartial = item.status === "partial";
    const machineColor = item.machine === "4ft" ? Colors.machine4ft : Colors.machine6ft;
    const groupSize = group.items.length;

    return (
      <View
        key={item.id}
        style={[
          T.rowWrap,
          isDone && T.rowCompleted,
          isRunning && { borderWidth: 1.5, borderColor: machineColor, backgroundColor: item.machine === "4ft" ? "#EFF6FF" : "#ECFDF5" },
          !isLastInGroup && { borderBottomWidth: 0 },
        ]}
      >
        <TouchableOpacity
          style={T.dataRow}
          activeOpacity={isDone ? 1 : 0.6}
          onPress={() => handlePaperTap(item, selectedOrder?.orderNumber ?? "")}
          disabled={isDone}
        >
          {/* # */}
          <Text style={[T.cell, T.colHash, T.cellNum]}>
            {isFirstInGroup ? idx + 1 : ""}
          </Text>

          {/* Paper thumbnail + code + name + stock cards */}
          <View style={[T.colPapers, T.cellPapers]}>
            {isFirstInGroup ? (
              <View style={T.paperImgWrap}>
                <Image
                  source={{ uri: group.paperUrl || PLACEHOLDER_IMG }}
                  style={T.paperImg}
                  resizeMode="cover"
                />
                <Text style={[T.imgKg, group.paperStock <= 0 && T.imgKgZero]}>
                  {group.paperStock} kg
                </Text>
              </View>
            ) : (
              <View style={{ width: 30 }} />
            )}
            <View style={T.paperTextCol}>
              {isFirstInGroup ? (
                <>
                  <View style={T.paperCodeRow}>
                    <Text style={T.paperCode} numberOfLines={1}>{group.paperCode}</Text>
                    {item.isBSL && (
                      <View style={T.bslBadge}><Text style={T.bslBadgeText}>BSL</Text></View>
                    )}
                  </View>
                  <Text style={T.paperName} numberOfLines={1}>{group.paperName}</Text>
                </>
              ) : null}
            </View>
            {/* AC Stock card */}
            {isFirstInGroup && (
              <View style={[T.acStockCard, group.acRoomStock <= 0 && T.acStockCardZero]}>
                <Text style={T.acStockLbl}>AC</Text>
                <Text style={[T.acStockVal, group.acRoomStock <= 0 && T.acStockValZero]}>
                  {group.acRoomStock ?? 0}
                </Text>
              </View>
            )}
          </View>

          {/* Finish + machine badge */}
          <View style={T.colFinishWrap}>
            <Text style={[T.cell, T.colFinish]}>{item.finish}</Text>
            {isRunning && (
              <View style={[T.machineBadge, { backgroundColor: machineColor }]}>
                <View style={T.machineBadgeDot} />
                <Text style={T.machineBadgeText}>{item.machine}</Text>
              </View>
            )}
          </View>

          {/* Qty: produced/requested */}
          <View style={T.colQty}>
            <Text style={[T.qtyNum, isDone && T.qtyDone]} numberOfLines={1}>
              {item.sheetsProduced}/{item.sheetsRequested}
            </Text>
            {item.sheetsRemaining > 0 && item.sheetsRemaining < item.sheetsRequested && (
              <Text style={T.qtyLeft}>{item.sheetsRemaining} {t("bal", "बाकी")}</Text>
            )}
          </View>

          {/* Action button */}
          {!isDone && !isRunning && (
            <TouchableOpacity
              style={T.startBtn}
              onPress={() => handlePaperTap(item, selectedOrder?.orderNumber ?? "")}
              activeOpacity={0.7}
            >
              <Ionicons name="play-circle" size={22} color="#10B981" />
            </TouchableOpacity>
          )}
          {isRunning && (
            <TouchableOpacity
              style={T.startBtn}
              onPress={() => handlePaperTap(item, selectedOrder?.orderNumber ?? "")}
              activeOpacity={0.7}
            >
              <Ionicons name="stop-circle" size={22} color={machineColor} />
            </TouchableOpacity>
          )}
        </TouchableOpacity>
        {(item.remark || item.remarkAudioUrl) && (
          <RemarkBar remark={item.remark} audioUrl={item.remarkAudioUrl} />
        )}
      </View>
    );
  };

  // ── render: paper group ──────────────────────────────────────
  const renderGroup = ({ item: group, index }: { item: PaperGroup; index: number }) => {
    const groupKey = `${selectedOrderId}-${group.paperCode}`;
    const isExpanded = expandedGroups.has(groupKey);
    const hasLogs = group.logs.length > 0;

    return (
      <View>
        {group.items.map((item, idx) =>
          renderItemRow(item, group, index, idx === 0, idx === group.items.length - 1)
        )}

        {/* Expand toggle */}
        {hasLogs && (
          <TouchableOpacity
            style={T.expandToggle}
            onPress={() => toggleExpand(groupKey)}
            activeOpacity={0.7}
          >
            <Ionicons
              name={isExpanded ? "chevron-up" : "chevron-down"}
              size={12}
              color="#94A3B8"
            />
            <Text style={T.expandToggleText}>
              {isExpanded ? "Hide" : "Show"} {group.logs.length} log{group.logs.length > 1 ? "s" : ""}
            </Text>
          </TouchableOpacity>
        )}

        {/* Expanded logs */}
        {isExpanded && (
          <View style={T.expandRow}>
            {group.logs.map((log) => {
              const mc = log.machine_id === "4ft" ? Colors.machine4ft : Colors.machine6ft;
              const mcLight = log.machine_id === "4ft" ? Colors.machine4ftLight : Colors.machine6ftLight;
              const mcBorder = log.machine_id === "4ft" ? Colors.machine4ftBorder : Colors.machine6ftBorder;
              return (
                <View
                  key={log.id}
                  style={[T.logPill, { backgroundColor: mcLight, borderColor: mcBorder }]}
                >
                  <View style={[T.logDot, { backgroundColor: mc }]} />
                  <Text style={[T.logPillLabel, { color: mc }]}>
                    {log.machine_id ?? "—"}
                  </Text>
                  <Text style={T.logPillQty}>{log.sheets_cut ?? 0}</Text>
                  {log.end_time && (
                    <Text style={T.logPillMeta}>
                      {new Date(log.end_time).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  // ── machine chip ─────────────────────────────────────────────
  const MachineChip = ({
    label,
    status,
  }: {
    label: string;
    status: { busy: boolean; paperCode?: string };
  }) => {
    const isRunning = status.busy;
    const color = label === "4ft" ? Colors.machine4ft : Colors.machine6ft;
    return (
      <View
        style={[
          s.machineChip,
          isRunning
            ? { backgroundColor: color, borderColor: color }
            : { backgroundColor: Colors.inputBg, borderColor: Colors.border },
        ]}
      >
        <View style={[s.chipDot, { backgroundColor: isRunning ? "#fff" : Colors.textFaint }]} />
        <Text style={[s.chipLabel, { color: isRunning ? "#fff" : Colors.textPrimary }]}>
          {label}
        </Text>
        <Text style={[s.chipStatus, { color: isRunning ? "rgba(255,255,255,0.8)" : Colors.textFaint }]}>
          {isRunning ? `${t("Running", "चालू")}: ${status.paperCode}` : t("Idle", "बंद")}
        </Text>
      </View>
    );
  };

  // ── loading / error / empty ──────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={[s.safe, s.center]} edges={["top", "left", "right"]}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={s.loadingText}>{t("Loading production plan...", "लोड हो रहा है...")}</Text>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={[s.safe, s.center]} edges={["top", "left", "right"]}>
        <Ionicons name="alert-circle" size={40} color={Colors.error} />
        <Text style={s.errorText}>{error}</Text>
        <TouchableOpacity style={s.retryBtn} onPress={() => { setLoading(true); fetchData(); }}>
          <Text style={s.retryBtnText}>{t("Retry", "फिर से")}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (orders.length === 0) {
    return (
      <SafeAreaView style={[s.safe, s.center]} edges={["top", "left", "right"]}>
        <Ionicons name="document-text-outline" size={48} color={Colors.textFaint} />
        <Text style={s.emptyText}>{t("No papers in production queue", "कोई पेपर नहीं है काम के लिए")}</Text>
        <TouchableOpacity style={s.retryBtn} onPress={() => { setLoading(true); fetchData(); }}>
          <Text style={s.retryBtnText}>{t("Refresh", "फिर से लोड")}</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      {/* ── header ─────────────────────────────── */}
      <View style={s.topBar}>
        {/* Left: PI info or app title */}
        {selectedOrder ? (
          <View>
            <Text style={s.appTitle}>{selectedOrder.orderNumber}</Text>
            <Text style={s.appSub}>{selectedOrder.customerName}</Text>
          </View>
        ) : selectedOrderId === "__STOCK__" ? (
          <View>
            <Text style={s.appTitle}>{t("Stock Production", "स्टॉक का काम")}</Text>
            <Text style={s.appSub}>{t("For AC Room", "AC रूम के लिए")}</Text>
          </View>
        ) : (
          <View>
            <Text style={s.appTitle}>{t("Paper Production", "पेपर का काम")}</Text>
            <Text style={s.appSub}>{t("Impregnation Unit", "पेपर मशीन")}</Text>
          </View>
        )}

        {/* Center: progress stats + mark complete */}
        {selectedOrder && (
          <View style={s.progressCenter}>
            <Text style={s.progressBig}>
              {selectedOrder.papers.filter((p) => p.status === "done").length}
              <Text style={s.progressSlash}>/</Text>
              {selectedOrder.papers.length}
              <Text style={s.progressUnit}> {t("papers", "पेपर")}</Text>
            </Text>
            <Text style={s.progressSmall}>
              {selectedOrder.papers.reduce((a, p) => a + p.sheetsProduced, 0)}
              /{selectedOrder.papers.reduce((a, p) => a + p.sheetsRequested, 0)} {t("sheets", "शीट")}
            </Text>
            {selectedOrder.papers.every((p) => p.status === "done") && (
              <TouchableOpacity
                style={s.markCompleteBtn}
                onPress={() => handleMarkComplete(selectedOrder)}
                activeOpacity={0.7}
              >
                <Ionicons name="checkmark-done" size={12} color="#10B981" />
                <Text style={s.markCompleteText}>{t("Complete", "पूरा")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Right: machine chips + nav */}
        {/* Right: machine chips */}
        <View style={s.machineStrip}>
          <MachineChip label="4ft" status={m4} />
          <MachineChip label="6ft" status={m6} />
          <LangToggle />
        </View>
      </View>

      {/* ── order tabs with Home button ─────────── */}
      <View style={s.tabBarContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabBarScroll}
        >
          {/* Home tab */}
          <TouchableOpacity
            style={[s.tabIcon, isHome && s.tabIconActive]}
            onPress={() => setSelectedOrderId("__HOME__")}
            activeOpacity={0.7}
          >
            <Ionicons name="home" size={16} color={isHome ? "#fff" : "#64748B"} />
          </TouchableOpacity>

          {/* Stock production tab */}
          <TouchableOpacity
            style={[s.tabStock, selectedOrderId === "__STOCK__" && s.tabIconActive]}
            onPress={() => setSelectedOrderId("__STOCK__")}
            activeOpacity={0.7}
          >
            <Ionicons name="cube-outline" size={14} color={selectedOrderId === "__STOCK__" ? "#fff" : "#8B5CF6"} />
            <Text style={[s.tabStockText, selectedOrderId === "__STOCK__" && { color: "#fff" }]}>{t("Stock", "स्टॉक")}</Text>
          </TouchableOpacity>

          {/* Order tabs — urgent first */}
          {sortedOrders.map((order) => {
            const isActive = order.id === selectedOrderId;
            const prog = getOrderProgress(order);
            return (
              <TouchableOpacity
                key={order.id}
                style={[
                  s.tab,
                  isActive && s.tabActive,
                  prog.isAllDone && s.tabCompleted,
                  order.urgent && s.tabUrgent,
                ]}
                onPress={() => setSelectedOrderId(order.id)}
                onLongPress={() => toggleUrgent(order.id)}
                activeOpacity={0.7}
              >
                {order.urgent && (
                  <View style={s.urgentBadge}>
                    <Text style={s.urgentBadgeText}>!</Text>
                  </View>
                )}
                {prog.hasRunning && (
                  <View style={s.runningBadge}>
                    <View style={s.runningDot} />
                    <Text style={s.runningBadgeText}>{prog.runningMachine}</Text>
                  </View>
                )}
                <View style={s.tabTop}>
                  <Text style={[s.tabPI, isActive && s.tabPIActive]} numberOfLines={1}>
                    {order.orderNumber}
                  </Text>
                  {prog.isAllDone && (
                    <Ionicons name="checkmark-circle" size={11} color={Colors.success} />
                  )}
                </View>
                <Text style={[s.tabParty, isActive && s.tabPartyActive]} numberOfLines={1}>
                  {order.customerName.split(" ").slice(0, 2).join(" ")}
                </Text>
                <View style={s.tabProgressBar}>
                  <View
                    style={[
                      s.tabProgressFill,
                      {
                        width: `${prog.pct}%`,
                        backgroundColor: prog.isAllDone
                          ? Colors.success
                          : prog.hasProgress
                          ? Colors.warning
                          : Colors.border,
                      },
                    ]}
                  />
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── HOME VIEW ──────────────────────────── */}
      {isHome && (
        <ScrollView style={{ flex: 1, backgroundColor: Colors.background }} contentContainerStyle={{ padding: 12 }}>
          {/* Machine summary */}
          <View style={s.homeRow}>
            <View style={[s.homeCard, { borderLeftColor: "#3B82F6", borderLeftWidth: 4 }]}>
              <Text style={s.homeCardLabel}>4ft Machine</Text>
              <Text style={s.homeCardVal}>
                {orders.reduce((t, o) => t + o.paperGroups.reduce((g, gr) => g + gr.logs.filter((l) => l.machine_id === "4ft").reduce((a, l) => a + (l.sheets_cut ?? 0), 0), 0), 0)}
              </Text>
              <Text style={s.homeCardUnit}>sheets</Text>
            </View>
            <View style={[s.homeCard, { borderLeftColor: "#10B981", borderLeftWidth: 4 }]}>
              <Text style={s.homeCardLabel}>6ft Machine</Text>
              <Text style={s.homeCardVal}>
                {orders.reduce((t, o) => t + o.paperGroups.reduce((g, gr) => g + gr.logs.filter((l) => l.machine_id === "6ft").reduce((a, l) => a + (l.sheets_cut ?? 0), 0), 0), 0)}
              </Text>
              <Text style={s.homeCardUnit}>sheets today</Text>
            </View>
          </View>

          {/* Overall stats */}
          <View style={s.homeRow}>
            <View style={s.homeStatBox}>
              <Text style={s.homeStatNum}>{orders.length}</Text>
              <Text style={s.homeStatLabel}>{t("Orders", "ऑर्डर")}</Text>
            </View>
            <View style={s.homeStatBox}>
              <Text style={s.homeStatNum}>{shiftTotals.totalPapers}</Text>
              <Text style={s.homeStatLabel}>{t("Papers", "पेपर")}</Text>
            </View>
            <View style={s.homeStatBox}>
              <Text style={[s.homeStatNum, { color: "#10B981" }]}>{shiftTotals.producedSheets}</Text>
              <Text style={s.homeStatLabel}>{t("Produced", "हो गया")}</Text>
            </View>
            <View style={s.homeStatBox}>
              <Text style={[s.homeStatNum, { color: "#F59E0B" }]}>{shiftTotals.totalSheets - shiftTotals.producedSheets}</Text>
              <Text style={s.homeStatLabel}>{t("Pending", "बाकी")}</Text>
            </View>
          </View>

          {/* Order-wise progress */}
          <Text style={s.homeSectionTitle}>{t("Order Progress", "ऑर्डर की प्रगति")}</Text>
          {orders.map((order) => {
            const prog = getOrderProgress(order);
            return (
              <TouchableOpacity
                key={order.id}
                style={s.homeOrderCard}
                onPress={() => setSelectedOrderId(order.id)}
                activeOpacity={0.7}
              >
                <View style={{ flex: 1 }}>
                  <View style={s.homeOrderTop}>
                    <Text style={s.homeOrderPI}>{order.orderNumber}</Text>
                    {order.urgent && (
                      <View style={s.homeUrgentDot} />
                    )}
                    {prog.isAllDone && (
                      <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                    )}
                  </View>
                  <Text style={s.homeOrderParty}>{order.customerName}</Text>
                  <View style={s.homeProgressBar}>
                    <View style={[s.homeProgressFill, { width: `${prog.pct}%`, backgroundColor: prog.isAllDone ? "#10B981" : prog.hasProgress ? "#F59E0B" : "#E2E8F0" }]} />
                  </View>
                </View>
                <View style={s.homeOrderRight}>
                  <Text style={s.homeOrderQty}>{prog.producedQty}/{prog.totalQty}</Text>
                  <Text style={s.homeOrderQtyLabel}>{t("sheets", "शीट")}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* ── STOCK VIEW ─────────────────────────── */}
      {selectedOrderId === "__STOCK__" && (
        <View style={{ flex: 1, backgroundColor: Colors.background }}>
          {/* Search */}
          <View style={s.stockSearchBar}>
            <Ionicons name="search" size={16} color="#94A3B8" />
            <TextInput
              style={s.stockSearchInput}
              placeholder={t("Search paper to start new production...", "पेपर ढूंढकर काम शुरू करें...")}
              placeholderTextColor="#94A3B8"
              value={stockSearch}
              onChangeText={setStockSearch}
            />
            {stockSearch.length > 0 && (
              <TouchableOpacity onPress={() => setStockSearch("")}>
                <Ionicons name="close-circle" size={16} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Search results (papers to start production on) */}
          {stockSearch.length > 0 ? (
            <FlatList
              data={allPapers.filter((p) => {
                const q = stockSearch.toLowerCase();
                return p.paper_code.toLowerCase().includes(q) || (p.paper_name ?? "").toLowerCase().includes(q);
              }).slice(0, 20)}
              keyExtractor={(p) => p.paper_code}
              contentContainerStyle={s.list}
              ListEmptyComponent={
                <View style={s.stockEmpty}>
                  <Ionicons name="cube-outline" size={40} color="#CBD5E1" />
                  <Text style={s.stockEmptyText}>{t("No paper found", "कोई पेपर नहीं मिला")}</Text>
                </View>
              }
              renderItem={({ item: paper }) => (
                <TouchableOpacity
                  style={s.stockPaperCard}
                  activeOpacity={0.7}
                  onPress={() => {
                    const stockPaper: PaperItem = {
                      id: `stock-${paper.paper_code}`,
                      paperCode: paper.paper_code,
                      paperName: paper.paper_name ?? paper.paper_code,
                      gsm: paper.paper_gsm ?? 0,
                      finish: "STOCK",
                      sheetsRequested: 0,
                      sheetsProduced: 0,
                      sheetsRemaining: 0,
                      status: "pending",
                      orderId: "",
                      isBSL: false,
                      sourceItemIds: [],
                      remark: null,
                      remarkAudioUrl: null,
                      size: "8X4",
                    };
                    setStartPaper({ paper: stockPaper, orderNumber: "STOCK" });
                    setStockSearch("");
                  }}
                >
                  <Image
                    source={{ uri: paper.paper_url || "https://placehold.co/60x60/eee/ccc?text=P" }}
                    style={s.stockPaperImg}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={s.stockPaperCode}>{paper.paper_code}</Text>
                    <Text style={s.stockPaperName} numberOfLines={1}>{paper.paper_name}</Text>
                  </View>
                  {(paper.ac_room_stock ?? 0) > 0 && (
                    <View style={s.stockACBadge}>
                      <Text style={s.stockACLabel}>AC</Text>
                      <Text style={s.stockACVal}>{paper.ac_room_stock}</Text>
                    </View>
                  )}
                  <Ionicons name="play-circle" size={28} color="#10B981" />
                </TouchableOpacity>
              )}
            />
          ) : (
            <FlatList
              data={(activeStockPaper ? [{ __running: true } as any] : []).concat(stockLogs as any[])}
              keyExtractor={(item, idx) => item.__running ? "__running__" : (item.id as string) + idx}
              contentContainerStyle={s.list}
              ListHeaderComponent={
                <View style={s.stockSectionHeader}>
                  <Text style={s.stockSectionTitle}>{t("Today's Stock Production", "आज का स्टॉक काम")}</Text>
                  <Text style={s.stockSectionCount}>
                    {stockLogs.reduce((sum, l) => sum + (l.sheets_cut ?? 0), 0)} sheets
                  </Text>
                </View>
              }
              ListEmptyComponent={
                <View style={s.stockEmpty}>
                  <Ionicons name="document-text-outline" size={40} color="#CBD5E1" />
                  <Text style={s.stockEmptyText}>
                    {t("No stock production yet today.", "आज अभी तक कोई स्टॉक का काम नहीं।")}{"\n"}{t("Search above to select a paper.", "ऊपर ढूंढकर पेपर चुनें।")}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                // Running stock paper (tap to close)
                if ((item as any).__running && activeStockPaper) {
                  const mc = activeStockPaper.machine === "4ft" ? Colors.machine4ft : Colors.machine6ft;
                  return (
                    <TouchableOpacity
                      style={[s.stockLogCard, { borderColor: mc, borderWidth: 2 }]}
                      activeOpacity={0.7}
                      onPress={() => setClosePaper({ paper: activeStockPaper, orderNumber: "STOCK" })}
                    >
                      <View style={[s.stockLogMachineBadge, { backgroundColor: mc }]}>
                        <Text style={s.stockLogMachineText}>{activeStockPaper.machine}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.stockPaperCode}>{activeStockPaper.paperCode}</Text>
                        <Text style={s.stockPaperName} numberOfLines={1}>
                          {t("RUNNING", "चालू")} · {activeStockPaper.openingWeight} kg
                        </Text>
                      </View>
                      <Text style={[s.stockLogCloseLabel, { color: mc }]}>{t("CLOSE", "बंद करें")}</Text>
                    </TouchableOpacity>
                  );
                }
                // Completed stock log
                const log = item as ProductionLogRow;
                const mc = log.machine_id === "4ft" ? Colors.machine4ft : Colors.machine6ft;
                const paperMeta = allPapers.find((p) => p.paper_code === log.paper_code);
                const timeStr = log.end_time
                  ? new Date(log.end_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                  : "—";
                return (
                  <View style={s.stockLogCard}>
                    <View style={[s.stockLogMachineBadge, { backgroundColor: mc }]}>
                      <Text style={s.stockLogMachineText}>{log.machine_id}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.stockPaperCode}>{log.paper_code}</Text>
                      <Text style={s.stockPaperName} numberOfLines={1}>
                        {paperMeta?.paper_name ?? ""}
                      </Text>
                      <Text style={s.stockLogMeta}>
                        {timeStr} · {log.consumption ?? 0} kg used
                      </Text>
                    </View>
                    <View style={s.stockLogQty}>
                      <Text style={s.stockLogQtyNum}>{log.sheets_cut ?? 0}</Text>
                      <Text style={s.stockLogQtyLabel}>{t("sheets", "शीट")}</Text>
                    </View>
                  </View>
                );
              }}
            />
          )}
        </View>
      )}

      {/* ── ORDER DETAIL VIEW ──────────────────── */}
      {selectedOrder && (
        <FlatList
          data={selectedOrder.paperGroups}
          keyExtractor={(g) => g.paperCode}
          renderItem={renderGroup}
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* ── modals ─────────────────────────────── */}
      <StartProductionSheet
        visible={!!startPaper}
        paper={startPaper?.paper ?? null}
        orderNumber={startPaper?.orderNumber ?? ""}
        busyMachines={getBusyMachines(orders)}
        onClose={() => setStartPaper(null)}
        onStart={handleStart}
      />
      <CloseProductionSheet
        visible={!!closePaper}
        paper={closePaper?.paper ?? null}
        orderNumber={closePaper?.orderNumber ?? ""}
        siblings={
          closePaper
            ? (selectedOrder?.paperGroups
                .find((g) => g.items.some((i) => i.id === closePaper.paper.id))
                ?.items ?? [])
            : []
        }
        onClose={() => setClosePaper(null)}
        onCompleteMulti={handleCompleteMulti}
      />

      {/* ── FAB — More menu ─────────────────── */}
      <TouchableOpacity
        style={s.fab}
        onPress={() => router.push("/more")}
        activeOpacity={0.8}
      >
        <Ionicons name="apps" size={24} color="#fff" />
      </TouchableOpacity>
    </SafeAreaView>
  );
}

// ── Table styles (T) — matches lamination app exactly ─────────────
const T = StyleSheet.create({
  /* ── column widths ────────────────────── */
  colHash: { width: 22 },
  colPapers: { flex: 1, maxWidth: 350 },
  colFinishWrap: { width: 70, alignItems: "center" as const, justifyContent: "center" as const, gap: 3 },
  colFinish: { textAlign: "center" as const },
  colQty: { width: 72, alignItems: "center" as const, justifyContent: "center" as const, paddingRight: 6, marginLeft: "auto" as const },

  /* ── row ──────────────────────────────── */
  rowWrap: {
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowCompleted: { borderLeftWidth: 5, borderLeftColor: "#10B981" },
  dataRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    minHeight: 52,
    paddingVertical: 5,
    paddingHorizontal: 6,
  },

  /* ── cells ────────────────────────────── */
  cell: { fontSize: 13, color: "#1E293B", textAlign: "center" as const, fontWeight: "700" as const },
  cellNum: { fontSize: 10, fontWeight: "600" as const, color: "#94A3B8" },

  /* ── paper column ─────────────────────── */
  cellPapers: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 4,
    gap: 4,
  },
  paperImgWrap: { alignItems: "center" as const },
  paperImg: {
    width: 30,
    height: 38,
    borderRadius: 3,
    backgroundColor: "#F1F5F9",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#CBD5E1",
  },
  imgKg: { fontSize: 6, fontWeight: "700" as const, color: "#94A3B8", marginTop: 1 },
  imgKgZero: { color: "#EF4444" },
  paperTextCol: { flex: 1 },
  paperCodeRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4 },
  paperCode: { fontSize: 10, fontWeight: "800" as const, color: "#0F172A" },
  paperName: { fontSize: 9, fontWeight: "500" as const, color: "#64748B", marginTop: 0, textTransform: "uppercase" as const, lineHeight: 11 },
  bslBadge: {
    backgroundColor: "#DBEAFE",
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  bslBadgeText: { fontSize: 7, fontWeight: "900" as const, color: "#2563EB" },

  /* ── expand toggle ────────────────────── */
  expandToggle: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
    paddingVertical: 4,
    backgroundColor: "#F8FAFC",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  expandToggleText: {
    fontSize: 8,
    fontWeight: "700" as const,
    color: "#94A3B8",
    textTransform: "uppercase" as const,
    letterSpacing: 0.3,
  },

  /* ── expanded logs ────────────────────── */
  expandRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#F8FAFC",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  logPill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  logDot: { width: 5, height: 5, borderRadius: 3 },
  logPillLabel: { fontSize: 8, fontWeight: "800" as const },
  logPillQty: { fontSize: 10, fontWeight: "900" as const, color: "#1E293B" },
  logPillMeta: { fontSize: 7, fontWeight: "600" as const, color: "#94A3B8" },

  /* ── AC stock card ──────────────────────*/
  acStockCard: {
    width: 40,
    alignSelf: "stretch" as const,
    backgroundColor: "#ECFDF5" as const,
    borderWidth: 1.5,
    borderColor: "#10B981",
    borderRadius: 6,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 4,
    marginLeft: 6,
  },
  acStockCardZero: { backgroundColor: "#F1F5F9", borderColor: "#CBD5E1" },
  acStockLbl: { fontSize: 7, fontWeight: "800" as const, color: "#64748B", letterSpacing: 0.3 },
  acStockVal: { fontSize: 13, fontWeight: "900" as const, color: "#059669", marginTop: 1 },
  acStockValZero: { color: "#94A3B8" },

  /* ── action button ──────────────────────*/
  startBtn: {
    width: 32,
    justifyContent: "center" as const,
    alignItems: "center" as const,
  },

  /* ── machine badge ──────────────────────*/
  machineBadge: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  machineBadgeDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#fff",
  },
  machineBadgeText: {
    fontSize: 8,
    fontWeight: "900" as const,
    color: "#fff",
  },

  /* ── qty column ───────────────────────── */
  qtyNum: { fontSize: 13, fontWeight: "900" as const, color: "#0F172A", textAlign: "center" as const },
  qtyDone: { color: "#10B981" },
  qtyLeft: { fontSize: 9, fontWeight: "900" as const, color: "#F59E0B", marginTop: 1 },
});

// ── Screen-level styles (s) ───────────────────────────────────────
const s = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.headerBg,
  },
  center: {
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    color: Colors.textFaint,
    fontSize: 14,
    fontWeight: "600",
    marginTop: 8,
  },
  errorText: {
    color: Colors.error,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    paddingHorizontal: 32,
  },
  emptyText: {
    color: Colors.textFaint,
    fontSize: 15,
    fontWeight: "600",
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.1)",
    marginTop: 4,
  },
  retryBtnText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: Colors.headerBg,
  },
  appTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#fff",
  },
  appSub: {
    fontSize: 11,
    color: Colors.textFaint,
    marginTop: 1,
  },
  progressCenter: {
    alignItems: "center",
  },
  progressBig: {
    fontSize: 18,
    fontWeight: "900",
    color: "#fff",
  },
  progressSlash: {
    fontWeight: "400",
    color: "rgba(255,255,255,0.35)",
  },
  progressUnit: {
    fontSize: 11,
    fontWeight: "600",
    color: "rgba(255,255,255,0.5)",
  },
  progressSmall: {
    fontSize: 11,
    fontWeight: "700",
    color: "rgba(255,255,255,0.4)",
    marginTop: 1,
  },
  markCompleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(16,185,129,0.2)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 4,
  },
  markCompleteText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#10B981",
  },
  machineStrip: {
    flexDirection: "row",
    gap: 10,
  },
  fab: {
    position: "absolute",
    bottom: 20,
    right: 20,
    width: 48,
    height: 48,
    backgroundColor: "#0F172A",
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    elevation: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  machineChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: "900",
  },
  chipStatus: {
    fontSize: 11,
    fontWeight: "600",
  },

  tabBarContainer: {
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  tabBarScroll: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    alignItems: "center",
  },
  tabIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.inputBg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  tabIconActive: {
    backgroundColor: Colors.headerBg,
    borderColor: Colors.headerBg,
  },
  tabStock: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#F5F3FF",
    borderWidth: 1.5,
    borderColor: "#DDD6FE",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabStockText: {
    fontSize: 7,
    fontWeight: "800",
    color: "#8B5CF6",
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Colors.inputBg,
    borderWidth: 1.5,
    borderColor: Colors.border,
    minWidth: 90,
    maxWidth: 140,
    overflow: "visible" as const,
  },
  tabActive: {
    backgroundColor: Colors.headerBg,
    borderColor: Colors.headerBg,
  },
  tabCompleted: {
    borderColor: Colors.successBorder,
  },
  tabUrgent: {
    borderColor: Colors.errorBorder,
  },
  urgentBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Colors.error,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  urgentBadgeText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#fff",
  },
  runningBadge: {
    position: "absolute",
    top: -6,
    left: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: Colors.machine4ft,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 0,
    zIndex: 1,
  },
  runningDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#fff",
  },
  runningBadgeText: {
    fontSize: 6,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: 0.3,
  },
  tabTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 3,
  },
  tabPI: {
    fontSize: 10,
    fontWeight: "900",
    color: Colors.headerBg,
    letterSpacing: 0.3,
  },
  tabPIActive: {
    color: "#fff",
  },
  tabParty: {
    fontSize: 8,
    fontWeight: "600",
    color: Colors.textMuted,
    marginTop: 1,
  },
  tabPartyActive: {
    color: Colors.textFaint,
  },
  tabProgressBar: {
    height: 2,
    backgroundColor: Colors.border,
    borderRadius: 1,
    overflow: "hidden",
    marginTop: 4,
  },
  tabProgressFill: {
    height: "100%",
    borderRadius: 1,
  },

  /* ── stock view ────────────────────────── */
  stockSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    margin: 12,
    marginBottom: 0,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  stockSearchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: "#1E293B",
  },
  stockEmpty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    gap: 10,
  },
  stockEmptyText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#94A3B8",
    textAlign: "center",
    paddingHorizontal: 40,
  },
  stockPaperCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  stockPaperImg: {
    width: 36,
    height: 44,
    borderRadius: 4,
    backgroundColor: "#F1F5F9",
  },
  stockPaperCode: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0F172A",
  },
  stockPaperName: {
    fontSize: 9,
    fontWeight: "500",
    color: "#64748B",
    textTransform: "uppercase",
    marginTop: 2,
  },
  stockACBadge: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    alignItems: "center",
  },
  stockACLabel: {
    fontSize: 6,
    fontWeight: "800",
    color: "#059669",
  },
  stockACVal: {
    fontSize: 10,
    fontWeight: "900",
    color: "#059669",
  },
  stockSectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 6,
  },
  stockSectionTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: "#64748B",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  stockSectionCount: {
    fontSize: 11,
    fontWeight: "900",
    color: "#10B981",
  },
  stockLogCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
  },
  stockLogMachineBadge: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  stockLogMachineText: {
    fontSize: 11,
    fontWeight: "900",
    color: "#fff",
  },
  stockLogMeta: {
    fontSize: 9,
    fontWeight: "600",
    color: "#94A3B8",
    marginTop: 2,
  },
  stockLogQty: {
    alignItems: "center",
    paddingHorizontal: 8,
  },
  stockLogQtyNum: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0F172A",
  },
  stockLogQtyLabel: {
    fontSize: 8,
    fontWeight: "700",
    color: "#94A3B8",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  stockLogCloseLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.3,
    paddingHorizontal: 8,
  },

  /* ── home view ─────────────────────────── */
  homeRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  homeCard: {
    flex: 1, backgroundColor: "#fff", borderRadius: 12, padding: 14,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  homeCardLabel: { fontSize: 10, fontWeight: "700", color: "#64748B", textTransform: "uppercase" },
  homeCardVal: { fontSize: 28, fontWeight: "900", color: "#0F172A", marginTop: 4 },
  homeCardUnit: { fontSize: 9, fontWeight: "600", color: "#94A3B8", marginTop: 2 },
  homeStatBox: {
    flex: 1, backgroundColor: "#fff", borderRadius: 10, padding: 10,
    alignItems: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  homeStatNum: { fontSize: 20, fontWeight: "900", color: "#0F172A" },
  homeStatLabel: { fontSize: 8, fontWeight: "700", color: "#94A3B8", textTransform: "uppercase", marginTop: 2 },
  homeSectionTitle: {
    fontSize: 11, fontWeight: "800", color: "#64748B",
    textTransform: "uppercase", letterSpacing: 0.3, marginTop: 8, marginBottom: 8,
  },
  homeOrderCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#fff", borderRadius: 10, padding: 12, marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "#E2E8F0",
  },
  homeOrderTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  homeOrderPI: { fontSize: 12, fontWeight: "800", color: "#0F172A" },
  homeUrgentDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#EF4444" },
  homeOrderParty: { fontSize: 10, fontWeight: "500", color: "#64748B", marginTop: 2 },
  homeProgressBar: {
    height: 3, backgroundColor: "#E2E8F0", borderRadius: 2, overflow: "hidden", marginTop: 6,
  },
  homeProgressFill: { height: "100%", borderRadius: 2 },
  homeOrderRight: { alignItems: "center", marginLeft: 12 },
  homeOrderQty: { fontSize: 14, fontWeight: "900", color: "#0F172A" },
  homeOrderQtyLabel: { fontSize: 8, fontWeight: "600", color: "#94A3B8" },

  list: {
    paddingBottom: 32,
    backgroundColor: Colors.background,
    flexGrow: 1,
  },
});
