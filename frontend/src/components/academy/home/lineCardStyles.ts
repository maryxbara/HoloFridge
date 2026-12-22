import { StyleSheet } from 'react-native';
import { spacing, textStyles } from '@/theme';

/** The Academy card's text block (AcademyHomeCard), shared by the Coach Line Home cards so all are one height. */
export const lineStyles = StyleSheet.create({
  body: { flex: 1, minWidth: 0 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1 },
  title: { ...textStyles.cardTitle, marginTop: spacing.xs },
  meta: { ...textStyles.caption, marginTop: 2 },
});
