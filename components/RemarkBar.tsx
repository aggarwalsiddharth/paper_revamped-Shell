import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

interface Props {
  remark: string | null;
  audioUrl: string | null;
}

export default function RemarkBar({ remark, audioUrl }: Props) {
  const player = useAudioPlayer(audioUrl ? { uri: audioUrl } : null);
  const status = useAudioPlayerStatus(player);

  if (!remark && !audioUrl) return null;

  const togglePlay = () => {
    if (!audioUrl) return;
    if (status.playing) {
      player.pause();
    } else {
      if (status.currentTime >= (status.duration || 0) - 0.05) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  return (
    <View style={s.row}>
      {audioUrl ? (
        <TouchableOpacity style={s.playBtn} onPress={togglePlay} activeOpacity={0.7}>
          <Ionicons
            name={status.playing ? "pause" : "volume-medium"}
            size={14}
            color="#fff"
          />
        </TouchableOpacity>
      ) : (
        <Ionicons name="chatbubble-ellipses" size={11} color="#DC2626" />
      )}
      {remark ? (
        <Text style={s.text} numberOfLines={2}>
          {remark}
        </Text>
      ) : (
        <Text style={[s.text, { fontStyle: "italic", color: "#94A3B8" }]}>Voice remark</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FEF2F2",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#FECACA",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  text: {
    flex: 1,
    fontSize: 10,
    fontWeight: "600",
    color: "#B91C1C",
    fontStyle: "italic",
  },
  playBtn: {
    width: 26,
    height: 22,
    borderRadius: 6,
    backgroundColor: "#3B82F6",
    alignItems: "center",
    justifyContent: "center",
  },
});
