/**
 * Profile row (spec 13): "Holo Academy" with the rank and Chef score, opening
 * Skills. Renders nothing without Academy access, so Profile is unchanged
 * while academy_v1 is off. With academy_v2 on, "Certificates: n of 15"
 * follows it and opens the wall. Local runs with ACADEMY_V2_FORCE=1 add
 * "Preview v2" (development builds only).
 */

import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { GroupRow } from '@/components/profile/ProfileGroup';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { levelProgress } from '@/achievements/catalog';
import { chefScore } from '@/academy/skills';
import { localDate } from '@/academy/lesson';
import { useAcademyV2 } from '@/academy/v2';
import { useAcademyV2Preview } from '@/academy/preview';
import { WALL_SIZE } from '@/academy/exam';

export const AcademyProfileRow: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const open = useAcademyStore((s) => s.access?.academy === true);
  const completions = useAcademyStore((s) => s.state?.completions);
  const certificates = useAcademyStore((s) => s.state?.v2?.certificates?.length ?? 0);
  const v2 = useAcademyV2();
  const preview = useAcademyV2Preview();
  const totalXp = useAchievementsV2((s) => s.data?.summary?.totalXp ?? 0);
  if (!open) return null;
  const rank = t(`achievementsV2.ranks.${levelProgress(totalXp).rank.key}.name`);
  const score = chefScore(completions ?? [], localDate());
  return (
    <>
      <GroupRow
        label={t('academy.profile.row')}
        value={t('academy.profile.value', { rank, score })}
        icon="school-outline"
        onPress={() => navigation.navigate('AcademySkills')}
        testID="profile-academy"
      />
      {v2 ? (
        <GroupRow
          label={t('academy.v3.profile_wall', { n: certificates, total: WALL_SIZE })}
          icon="ribbon-outline"
          onPress={() => navigation.navigate('AcademyWall')}
          testID="profile-academy-wall"
        />
      ) : null}
      {preview ? <GroupRow label={t('academy.preview.row')} icon="flask-outline" onPress={() => navigation.navigate('AcademyV2Preview')} testID="profile-academy-preview" /> : null}
      {preview ? <GroupRow label={t('coach.preview.row')} icon="flask-outline" onPress={() => navigation.navigate('CoachPreview')} testID="profile-coach-preview" /> : null}
    </>
  );
};
