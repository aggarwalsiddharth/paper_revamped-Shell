import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useLang } from "../lib/i18n";

export default function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <View style={s.wrap}>
      <TouchableOpacity
        style={[s.btn, lang === "en" && s.btnActive]}
        onPress={() => setLang("en")}
        activeOpacity={0.7}
      >
        <Text style={[s.txt, lang === "en" && s.txtActive]}>ENG</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[s.btn, lang === "hi" && s.btnActive]}
        onPress={() => setLang("hi")}
        activeOpacity={0.7}
      >
        <Text style={[s.txt, lang === "hi" && s.txtActive]}>हिं</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 6,
    padding: 2,
    gap: 2,
  },
  btn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
  },
  btnActive: {
    backgroundColor: "#fff",
  },
  txt: {
    fontSize: 10,
    fontWeight: "800",
    color: "rgba(255,255,255,0.7)",
    letterSpacing: 0.3,
  },
  txtActive: {
    color: "#0F172A",
  },
});
