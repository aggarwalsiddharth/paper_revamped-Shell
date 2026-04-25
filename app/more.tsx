import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useLang } from "../lib/i18n";

export default function MoreScreen() {
  const router = useRouter();
  const { t } = useLang();

  const items = [
    {
      href: "/history",
      icon: "time" as const,
      label: t("Production\nHistory", "पुराना\nकाम"),
      color: "#3B82F6",
      bg: "#EFF6FF",
    },
    {
      href: "/paper-stock",
      icon: "cube" as const,
      label: t("Paper\nStock", "पेपर\nस्टॉक"),
      color: "#10B981",
      bg: "#ECFDF5",
    },
    {
      href: "/purchase",
      icon: "cart" as const,
      label: t("Paper\nReceiving", "पेपर\nआया"),
      color: "#F59E0B",
      bg: "#FFFBEB",
    },
    {
      href: "/paper-stock",
      icon: "warning" as const,
      label: t("Low Stock\nAlerts", "कम स्टॉक\nचेतावनी"),
      color: "#EF4444",
      bg: "#FEF2F2",
    },
  ];

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <View style={s.grid}>
        {items.map((item) => (
          <TouchableOpacity
            key={item.label}
            style={s.gridItem}
            onPress={() => router.push(item.href as any)}
            activeOpacity={0.7}
          >
            <View style={[s.iconCircle, { backgroundColor: item.bg }]}>
              <Ionicons name={item.icon} size={32} color={item.color} />
            </View>
            <Text style={s.gridText}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8FAFC" },
  grid: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 8,
  },
  gridItem: {
    width: "50%",
    height: "50%",
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  gridText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
    marginTop: 12,
    lineHeight: 20,
  },
});
