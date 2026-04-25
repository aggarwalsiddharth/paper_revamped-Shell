import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LangProvider, useLang } from "../lib/i18n";

function LocalizedStack() {
  const { t } = useLang();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#0F172A" },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "700", fontSize: 18 },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="history" options={{ title: t("Production History", "पुराना काम") }} />
      <Stack.Screen name="paper-stock" options={{ title: t("Paper Stock", "पेपर स्टॉक") }} />
      <Stack.Screen name="purchase" options={{ title: t("Paper Receiving", "पेपर आया") }} />
      <Stack.Screen name="more" options={{ title: t("More Options", "और विकल्प") }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <LangProvider>
      <StatusBar style="light" />
      <LocalizedStack />
    </LangProvider>
  );
}
