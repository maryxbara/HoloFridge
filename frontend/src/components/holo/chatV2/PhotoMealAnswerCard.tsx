/**
 * Chat v2 photo answer (mockup `chat-04-dieting-photo`): one row per recognised
 * item with its emoji, "name · ~g" and the server's kcal, then "Log meal" and
 * "Edit amounts", and a note that the amounts are estimated. Both buttons open the photo-meal
 * result screen with this preview, where the amounts, the slot and the fridge
 * toggle are confirmed — nothing is logged from the chat itself.
 *
 * Numbers come from the preview the server computed (FatSecret / Open Food
 * Facts); an unmatched row says so and shows none.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { borderRadius, spacing } from '@/theme';
import type { PhotoPreview, PreviewItem } from '@/kcal/photoApi';
import { leastCertainItem } from '@/kcal/photoEstimate';
import { resolveProductEmojiForNames } from '@/lib/emoji/resolveProductEmoji';
import { AnswerActions, AnswerLink, AnswerNote, AnswerRow, useChatV2Palette } from './AnswerPrimitives';
import { useLeavePanel } from './ChatPanelContext';

/**
 * The `photo_meal` card as the backend sends it: the preview plus its photo
 * path. The path is null for a meal the user typed out in chat — same card,
 * same "Log meal", no picture.
 */
export interface PhotoMealCardData extends PhotoPreview {
  type?: 'photo_meal';
  photo_path?: string | null;
}

interface Props {
  card: PhotoMealCardData;
  /** The picture as taken, when the turn was sent from this device. */
  photoUri?: string;
  testID?: string;
}

function toPreview(card: PhotoMealCardData): PhotoPreview {
  return {
    preview_id: card.preview_id,
    items: card.items,
    totals: card.totals,
    kcal_low: card.kcal_low ?? null,
    kcal_high: card.kcal_high ?? null,
    range: card.range ?? null,
    recommended: card.recommended ?? null,
    is_estimate: true,
    expires_in: card.expires_in,
  };
}

export const PhotoMealAnswerCard: React.FC<Props> = ({ card, photoUri, testID = 'photo-meal-answer' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const navigation = useNavigation<any>();
  const leavePanel = useLeavePanel();

  const items: PreviewItem[] = Array.isArray(card.items) ? card.items : [];
  if (!card.preview_id || items.length === 0) return null;

  const open = () => leavePanel(() => navigation.navigate('PhotoMeal', { preview: toPreview(card), photoUri: photoUri ?? null }));
  const unsure = leastCertainItem(items);
  const range = card.range && card.range.kcal_max > card.range.kcal_min ? card.range : null;
  const rec = card.recommended ?? null;

  return (
    <View testID={testID}>
      {items.map((item, index) => {
        const unmatched = item.db_source === 'unmatched';
        const kcal = item.estimate ? t('photo.estimate_kcal', { count: item.kcal }) : t('holoChatV2.photo.kcal', { count: item.kcal });
        const isUnsure = !unmatched && unsure?.idx === item.idx;
        return (
          <AnswerRow
            key={`${item.idx}-${item.name}`}
            emoji={resolveProductEmojiForNames([item.name, item.name_en])}
            title={`${item.name} · ${t('photo.pin_grams', { count: item.grams })}`}
            detail={unmatched ? t('photo.unmatched') : isUnsure ? `${kcal} · ${t('holoChatV2.photo.grams_likely', { low: item.grams_min, high: item.grams_max })}` : kcal}
            detailColor={unmatched || isUnsure ? p.warn : p.muted}
            divider={index < items.length - 1}
            testID={`${testID}-row-${index}`}
          />
        );
      })}
      {range || rec ? (
        <View style={[styles.sum, { backgroundColor: p.rowSurface }]} testID={`${testID}-estimate`}>
          <View style={styles.sumTop}>
            <Text style={[styles.sumKcal, { color: p.text }]}>{t('holoChatV2.photo.total', { kcal: card.totals.kcal })}</Text>
            {range ? <Text style={[styles.sumMuted, { color: p.muted }]}>{t('holoChatV2.photo.likely', { low: range.kcal_min, high: range.kcal_max })}</Text> : null}
          </View>
          {rec ? (
            <Text style={[styles.sumMuted, styles.sumRec, { color: p.muted }]} testID={`${testID}-recommended`}>
              {t('holoChatV2.photo.recommended', { kcal: rec.kcal, protein: rec.protein_g, carbs: rec.carbs_g, fat: rec.fat_g })}
            </Text>
          ) : null}
        </View>
      ) : null}
      <AnswerActions
        stacked
        primary={{ label: t('holoChatV2.photo.log'), onPress: open, testID: `${testID}-log` }}
      />
      <AnswerLink label={t('holoChatV2.photo.edit')} onPress={open} testID={`${testID}-edit`} />
      <AnswerNote text={t(card.photo_path === null ? 'holoChatV2.photo.note_typed' : 'holoChatV2.photo.note')} />
    </View>
  );
};

const styles = StyleSheet.create({
  sum: { marginTop: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderRadius: borderRadius.medium },
  sumTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  sumKcal: { fontSize: 17, fontWeight: '700' },
  sumMuted: { fontSize: 13, lineHeight: 18 },
  sumRec: { marginTop: 2 },
});
