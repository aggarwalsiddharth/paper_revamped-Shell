export type MachineName = "4ft" | "6ft";

/** Raw row from pi_data table */
export interface PIDataRow {
  pi_number: string;
  "party_name_&_address": string;
  is_urgent: boolean;
}

/** Raw row from pi_items table */
export interface PIItemRow {
  id: number;
  pi_number: string;
  paper1_code: string;
  paper2_code: string;
  quantity: number;
  finish: string;
  size: string;
  thickness: string;
  board_category: string;
  grade: string;
  remark: string | null;
  remark_audio_url: string | null;
}

/** Raw row from det_paper_stock_duplicate */
export interface PaperStockRow {
  paper_code: string;
  paper_name: string;
  paper_gsm: number | null;
  paper_stock: number | null;
  ac_room_stock: number | null;
  paper_url: string | null;
}

/** Row from paper_production_log (our new table) */
export interface ProductionLogRow {
  id: string;
  paper_code: string;
  pi_number: string | null;
  finish: string | null;
  machine_id: MachineName | null;
  opening_weight: number | null;
  closing_weight: number | null;
  consumption: number | null;
  sheets_cut: number | null;
  start_time: string | null;
  end_time: string | null;
  shift: string | null;
  production_date: string | null;
  remarks: string | null;
}

// ── Derived UI types ────────────────────────────────────────────

export type DisplayStatus = "pending" | "in_progress" | "partial" | "done";

/** A paper requirement derived from pi_items — one per paper_code + finish combo */
export interface PaperItem {
  /** Synthetic id: pi_number-paper_code-finish */
  id: string;
  paperCode: string;
  paperName: string;
  gsm: number;
  finish: string;
  sheetsRequested: number;
  sheetsProduced: number;
  sheetsRemaining: number;
  status: DisplayStatus;
  machine?: MachineName;
  startTime?: string;
  openingWeight?: number;
  orderId: string;
  isBSL: boolean;
  /** pi_item IDs that contributed to this */
  sourceItemIds: number[];
  /** Remarks from source pi_items (unique, joined) */
  remark: string | null;
  /** First available audio remark URL */
  remarkAudioUrl: string | null;
  /** Dominant sheet size from source pi_items (e.g. "8X4") */
  size: string;
}

/** Papers clubbed by paper_code */
export interface PaperGroup {
  paperCode: string;
  paperName: string;
  gsm: number;
  paperStock: number;
  acRoomStock: number;
  paperUrl: string | null;
  items: PaperItem[];
  logs: ProductionLogRow[];
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  urgent: boolean;
  paperGroups: PaperGroup[];
  papers: PaperItem[];
}

// ── Transform DB rows → UI models ──────────────────────────────

/** Pick the size with the most sheets. Falls back to "8X4" if none. */
function dominantSize(counts: Map<string, number>): string {
  let best = "8X4";
  let bestCount = -1;
  for (const [size, c] of counts) {
    if (c > bestCount) {
      best = size;
      bestCount = c;
    }
  }
  return best;
}

/**
 * Parse size strings like "8X4" or "8x4" → effective paper area in m².
 * Adds a 2-inch trim allowance per dimension (1" per side) — the paper
 * sheet is always cut slightly oversized so the board can be side-trimmed.
 */
export function sizeToAreaM2(size: string): number {
  if (!size) return 0;
  const m = size.toLowerCase().match(/^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)$/);
  if (!m) return 0;
  const ft1 = parseFloat(m[1]);
  const ft2 = parseFloat(m[2]);
  const FT_TO_M = 0.3048;
  const TRIM_FT = 2 / 12; // 2 inches total per dimension (1" each side)
  return (ft1 + TRIM_FT) * (ft2 + TRIM_FT) * FT_TO_M * FT_TO_M;
}

export function buildOrders(
  piData: PIDataRow[],
  piItems: PIItemRow[],
  paperStock: PaperStockRow[],
  productionLogs: ProductionLogRow[] = []
): Order[] {
  const stockMap = new Map<string, PaperStockRow>();
  for (const s of paperStock) stockMap.set(s.paper_code, s);

  // Group pi_items by pi_number
  const itemsByPI = new Map<string, PIItemRow[]>();
  for (const item of piItems) {
    const arr = itemsByPI.get(item.pi_number) ?? [];
    arr.push(item);
    itemsByPI.set(item.pi_number, arr);
  }

  const orders: Order[] = [];

  for (const pi of piData) {
    const piNumber = pi.pi_number;
    const items = itemsByPI.get(piNumber) ?? [];
    if (items.length === 0) continue;

    const fullName = (pi["party_name_&_address"] ?? piNumber).replace(/[\n\r]+/g, " ").trim();
    const partyName = fullName.split(/\s+/).slice(0, 3).join(" ");

    // Derive paper requirements from pi_items
    // Each pi_item has paper1_code, paper2_code, quantity (boards)
    // BSL (paper1 == paper2): sheets = quantity * 2
    // Different: sheets = quantity for each paper
    interface PaperReq {
      paperCode: string;
      finish: string;
      sheets: number;
      isBSL: boolean;
      sourceItemIds: number[];
      remarks: Set<string>;
      audioUrls: Set<string>;
      /** Tally of sheets by size — we pick the dominant one */
      sizeCounts: Map<string, number>;
    }

    const reqMap = new Map<string, PaperReq>(); // key: paperCode-finish

    const addRemark = (req: PaperReq, item: PIItemRow) => {
      if (item.remark && item.remark.trim()) req.remarks.add(item.remark.trim());
      if (item.remark_audio_url) req.audioUrls.add(item.remark_audio_url);
    };
    const addSize = (req: PaperReq, size: string, sheets: number) => {
      req.sizeCounts.set(size, (req.sizeCounts.get(size) ?? 0) + sheets);
    };

    for (const item of items) {
      const isBSL = item.paper1_code === item.paper2_code;

      if (isBSL) {
        const sheetsForItem = item.quantity * 2;
        const key = `${item.paper1_code}-${item.finish}`;
        const existing = reqMap.get(key);
        if (existing) {
          existing.sheets += sheetsForItem;
          existing.sourceItemIds.push(item.id);
          addRemark(existing, item);
          addSize(existing, item.size, sheetsForItem);
        } else {
          const req: PaperReq = {
            paperCode: item.paper1_code,
            finish: item.finish,
            sheets: sheetsForItem,
            isBSL: true,
            sourceItemIds: [item.id],
            remarks: new Set(),
            audioUrls: new Set(),
            sizeCounts: new Map(),
          };
          addRemark(req, item);
          addSize(req, item.size, sheetsForItem);
          reqMap.set(key, req);
        }
      } else {
        // Paper 1
        const key1 = `${item.paper1_code}-${item.finish}`;
        const ex1 = reqMap.get(key1);
        if (ex1) {
          ex1.sheets += item.quantity;
          ex1.sourceItemIds.push(item.id);
          addRemark(ex1, item);
          addSize(ex1, item.size, item.quantity);
        } else {
          const req: PaperReq = {
            paperCode: item.paper1_code,
            finish: item.finish,
            sheets: item.quantity,
            isBSL: false,
            sourceItemIds: [item.id],
            remarks: new Set(),
            audioUrls: new Set(),
            sizeCounts: new Map(),
          };
          addRemark(req, item);
          addSize(req, item.size, item.quantity);
          reqMap.set(key1, req);
        }
        // Paper 2
        const key2 = `${item.paper2_code}-${item.finish}`;
        const ex2 = reqMap.get(key2);
        if (ex2) {
          ex2.sheets += item.quantity;
          ex2.sourceItemIds.push(item.id);
          addRemark(ex2, item);
          addSize(ex2, item.size, item.quantity);
        } else {
          const req: PaperReq = {
            paperCode: item.paper2_code,
            finish: item.finish,
            sheets: item.quantity,
            isBSL: false,
            sourceItemIds: [item.id],
            remarks: new Set(),
            audioUrls: new Set(),
            sizeCounts: new Map(),
          };
          addRemark(req, item);
          addSize(req, item.size, item.quantity);
          reqMap.set(key2, req);
        }
      }
    }

    // Get production logs for this PI
    const piLogs = productionLogs.filter((l) => l.pi_number === piNumber);

    // Build PaperItems from requirements
    const allPaperItems: PaperItem[] = [];

    for (const req of reqMap.values()) {
      const stock = stockMap.get(req.paperCode);
      // Sum sheets produced from logs for this paper+finish+PI
      const produced = piLogs
        .filter((l) => l.paper_code === req.paperCode && l.finish === req.finish && l.end_time)
        .reduce((s, l) => s + (l.sheets_cut ?? 0), 0);

      // Check if currently running (log with no end_time)
      const runningLog = piLogs.find(
        (l) => l.paper_code === req.paperCode && l.finish === req.finish && !l.end_time
      );

      const remaining = Math.max(0, req.sheets - produced);
      let status: DisplayStatus;
      if (remaining <= 0) {
        status = "done";
      } else if (runningLog) {
        status = "in_progress";
      } else if (produced > 0) {
        status = "partial";
      } else {
        status = "pending";
      }

      allPaperItems.push({
        id: `${piNumber}-${req.paperCode}-${req.finish}`,
        paperCode: req.paperCode,
        paperName: stock?.paper_name ?? req.paperCode,
        gsm: stock?.paper_gsm ?? 0,
        finish: req.finish,
        sheetsRequested: req.sheets,
        sheetsProduced: produced,
        sheetsRemaining: remaining,
        status,
        machine: runningLog?.machine_id ?? undefined,
        startTime: runningLog?.start_time ?? undefined,
        openingWeight: runningLog?.opening_weight ?? undefined,
        orderId: piNumber,
        isBSL: req.isBSL,
        sourceItemIds: req.sourceItemIds,
        remark: req.remarks.size > 0 ? Array.from(req.remarks).join(" · ") : null,
        remarkAudioUrl: req.audioUrls.size > 0 ? Array.from(req.audioUrls)[0] : null,
        size: dominantSize(req.sizeCounts),
      });
    }

    // Group by paper_code
    const byCode = new Map<string, PaperItem[]>();
    for (const p of allPaperItems) {
      const arr = byCode.get(p.paperCode) ?? [];
      arr.push(p);
      byCode.set(p.paperCode, arr);
    }

    const paperGroups: PaperGroup[] = [];
    for (const [code, codeItems] of byCode) {
      const stock = stockMap.get(code);
      codeItems.sort((a, b) => a.finish.localeCompare(b.finish));

      const groupLogs = piLogs.filter((l) => l.paper_code === code);

      paperGroups.push({
        paperCode: code,
        paperName: stock?.paper_name ?? code,
        gsm: stock?.paper_gsm ?? 0,
        paperStock: stock?.paper_stock ?? 0,
        acRoomStock: stock?.ac_room_stock ?? 0,
        paperUrl: stock?.paper_url ?? null,
        items: codeItems,
        logs: groupLogs.filter((l) => !!l.end_time),
      });
    }

    const flatPapers = paperGroups.flatMap((g) => g.items);

    orders.push({
      id: piNumber,
      orderNumber: piNumber,
      customerName: partyName,
      urgent: pi.is_urgent ?? false,
      paperGroups,
      papers: flatPapers,
    });
  }

  return orders;
}
