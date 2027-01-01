import { AI_VOICE_LABEL } from '@hallspeak/client-core/channel';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/theme/provider';
import { radius, withAlpha } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** Marks a channel whose voice is generated. A fact about the channel, so it carries no dot. */
export function AiVoiceChip() {
  const colors = useColors();

  return (
    <View style={[styles.chip, { backgroundColor: withAlpha(colors.foreground, 0.11) }]}>
      <Text style={[type.chip, styles.label, { color: colors.foreground }]}>{AI_VOICE_LABEL}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 24,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: radius.full,
  },
  label: { includeFontPadding: false },
});
