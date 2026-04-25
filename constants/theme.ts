import { Platform } from "react-native";

export const Colors = {
  // Core palette (matches lamination app)
  headerBg: "#0F172A",
  background: "#F8FAFC",
  card: "#fff",
  border: "#E2E8F0",

  // Text
  textPrimary: "#1E293B",
  textSecondary: "#475569",
  textMuted: "#64748B",
  textFaint: "#94A3B8",
  textLightest: "#CBD5E1",

  // Status
  success: "#10B981",
  successLight: "#ECFDF5",
  successBorder: "#A7F3D0",
  warning: "#F59E0B",
  warningLight: "#FFFBEB",
  warningBorder: "#FDE68A",
  error: "#EF4444",
  errorLight: "#FEF2F2",
  errorBorder: "#FECACA",
  orange: "#F97316",
  orangeLight: "#FFF7ED",
  orangeBorder: "#FED7AA",

  // Machine colors
  machine4ft: "#3B82F6",
  machine4ftLight: "#EFF6FF",
  machine4ftBorder: "#BFDBFE",
  machine6ft: "#10B981",
  machine6ftLight: "#ECFDF5",
  machine6ftBorder: "#A7F3D0",

  // Surfaces
  inputBg: "#F1F5F9",
  overlay: "rgba(15, 23, 42, 0.5)",
  disabledBg: "#CBD5E1",
};

export const Fonts = Platform.select({
  ios: { sans: "system-ui" },
  default: { sans: "normal" },
});
