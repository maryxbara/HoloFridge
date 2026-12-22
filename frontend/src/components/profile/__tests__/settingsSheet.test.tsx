/**
 * Settings pages in the Profile v2 look (9 Oct): the shared header / note /
 * danger button / option check, the v2 branch of SectionCard + SettingRow, and
 * source checks that every Settings screen gates on the Profile v2 hook, hides
 * the scroll arrows under it, and that the Trainer page has no deferred rows.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', divider: '#333', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B' },
    shadows: { level1: {}, level2: {} },
  }),
}));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name, testID }: { name: string; testID?: string }) => <Text testID={testID}>{name}</Text> };
});
jest.mock('@/components/ui/Card', () => {
  const { View } = require('react-native');
  return { Card: ({ children }: { children: React.ReactNode }) => <View testID="legacy-card">{children}</View> };
});

import { DangerButton, NoteCard, OptionCheck, SettingsPageHeader, SettingsV2Context, sheetV2, useSheetFrames } from '../SettingsSheet';
import { SectionCard, SettingRow } from '@/screens/profile/ProfileRows';

// Host nodes only: composite + host both carry the testID.
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props?.testID === id && typeof n.type === 'string');
const texts = (r: TestRenderer.ReactTestRenderer) => {
  const { Text } = require('react-native');
  return r.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
};

describe('SettingsPageHeader / NoteCard / DangerButton', () => {
  it('header shows eyebrow + title, back calls through, right slot renders', () => {
    const onBack = jest.fn();
    let r!: TestRenderer.ReactTestRenderer;
    const { Text } = require('react-native');
    act(() => {
      r = TestRenderer.create(<SettingsPageHeader eyebrow="Settings" title="Privacy & data" onBack={onBack} backLabel="Back" right={<Text testID="right-x">+</Text>} testID="pg" />);
    });
    expect(texts(r)).toEqual(expect.arrayContaining(['Settings', 'Privacy & data', '+']));
    act(() => r.root.findAll((n) => n.props?.testID === 'pg-back' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('note card shows the text with an icon; danger button is a ghost button with the critical colour', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(
        <>
          <NoteCard text="Your trainer never sees the fridge." icon="eye-off-outline" testID="note" />
          <DangerButton title="Delete account" onPress={() => {}} />
        </>,
      );
    });
    expect(texts(r)).toEqual(expect.arrayContaining(['eye-off-outline', 'Your trainer never sees the fridge.', 'Delete account']));
    expect(byId(r, 'note').length).toBeGreaterThan(0);
  });
});

describe('OptionCheck', () => {
  it('legacy: checkmark only when selected; v2: a circle always, filled with a check when selected', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(
        <>
          <OptionCheck selected={false} v2={false} testID="l-off" />
          <OptionCheck selected v2={false} testID="l-on" />
          <OptionCheck selected={false} v2 testID="v-off" />
          <OptionCheck selected v2 testID="v-on" />
        </>,
      );
    });
    expect(byId(r, 'l-off')).toHaveLength(0);
    expect(byId(r, 'l-on').length).toBeGreaterThan(0);
    const off = byId(r, 'v-off')[0];
    const on = byId(r, 'v-on')[0];
    expect(off.props.accessibilityState).toEqual({ selected: false });
    expect(on.props.accessibilityState).toEqual({ selected: true });
    const { Text } = require('react-native');
    expect(off.findAllByType(Text)).toHaveLength(0);
    expect(on.findAllByType(Text).map((n) => n.props.children)).toEqual(['checkmark']);
  });

  it('useSheetFrames: legacy frames are the old inline values, v2 frames are the card / tint values', () => {
    const seen: Record<string, unknown> = {};
    const Probe: React.FC<{ v2: boolean }> = ({ v2 }) => {
      const f = useSheetFrames(v2);
      seen[v2 ? 'v2' : 'legacy'] = { sheet: f.sheetFrame, list: f.listFrame, on: f.optionFrame(true), off: f.optionFrame(false) };
      return null;
    };
    act(() => {
      TestRenderer.create(
        <>
          <Probe v2={false} />
          <Probe v2 />
        </>,
      );
    });
    const legacy = seen.legacy as any;
    expect(legacy.sheet).toBeNull();
    expect(legacy.list).toBeNull();
    expect(legacy.on).toEqual({ backgroundColor: 'rgba(50, 192, 181, 0.28)', borderColor: '#32C0B5' });
    expect(legacy.off).toEqual({ backgroundColor: 'transparent', borderColor: '#333' });
    const v2 = seen.v2 as any;
    expect(v2.sheet).toEqual({ borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.1)' });
    expect(v2.on.backgroundColor).toBe('rgba(50, 192, 181, 0.12)');
    expect(v2.off.backgroundColor).toBe('transparent');
    expect(v2.off.borderBottomColor).toBe('#333');
    // The override sheet only carries keys the legacy sheet also has.
    for (const k of ['modalContent', 'modalHeader', 'modalTitle', 'dietTypeList', 'dietTypeOption', 'languageOption', 'allergyOption', 'sheetGroupLabel', 'rowLabel', 'budgetInputWrapper']) {
      expect(sheetV2).toHaveProperty(k);
    }
  });
});

describe('SectionCard / SettingRow under the v2 context', () => {
  const Rows = () => (
    <SectionCard title="Consents">
      <SettingRow label="AI features" icon="sparkles-outline" testID="r1" />
      <SettingRow label="Processors" icon="document-text-outline" chevron testID="r2" />
    </SectionCard>
  );

  it('legacy (no provider): the Card with the title inside, no chevrons', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<Rows />);
    });
    expect(byId(r, 'legacy-card')).toHaveLength(1);
    expect(texts(r)).not.toContain('chevron-forward');
  });

  it('v2: eyebrow + group card, GroupRow with the chevron on the row that asked for it', () => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(
        <SettingsV2Context.Provider value>
          <Rows />
        </SettingsV2Context.Provider>,
      );
    });
    expect(byId(r, 'legacy-card')).toHaveLength(0);
    const all = texts(r);
    expect(all).toContain('Consents');
    expect(all.filter((x) => x === 'chevron-forward')).toHaveLength(1);
    expect(byId(r, 'r1').length).toBeGreaterThan(0);
    expect(byId(r, 'r2').length).toBeGreaterThan(0);
  });
});

describe('Settings screens gate on Profile v2 (source)', () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, '../../../', rel), 'utf8');

  it('every Settings page reads useProfileV2 and swaps only header / styles', () => {
    for (const rel of ['screens/profile/PrivacyDataScreen.tsx', 'screens/profile/AboutScreen.tsx', 'screens/trainer/TrainerScreen.tsx', 'screens/profile/ProductSizesScreen.tsx', 'screens/profile/MyRecipesScreen.tsx', 'screens/profile/InsightDetailScreen.tsx', 'screens/auth/PrivacyPolicyScreen.tsx']) {
      const src = read(rel);
      expect(src).toContain("from '@/hooks/useProfileV2'");
      expect(src).toContain('<SettingsPageHeader');
    }
  });

  it('scroll arrows render only when Profile v2 is off', () => {
    expect(read('screens/profile/ProfileScreen.tsx')).toContain('{!profileV2Active && <ScrollArrows {...arrowProps} />}');
    for (const rel of ['screens/profile/MyRecipesScreen.tsx', 'screens/profile/InsightDetailScreen.tsx', 'screens/auth/PrivacyPolicyScreen.tsx']) {
      expect(read(rel)).toContain('{!v2 && <ScrollArrows {...arrowProps} />}');
    }
    expect(read('screens/profile/NotificationsScreen.tsx')).toContain('{!profileV2 && <ScrollArrows {...arrowProps} />}');
  });

  it('ProfileScreen sheets: StyleSheet swap, framed sheets, OptionCheck everywhere, allergies inside the diet sheet under v2', () => {
    const src = read('screens/profile/ProfileScreen.tsx');
    expect(src).toContain('const ms = React.useMemo(() => (profileV2Active ? { ...styles, ...sheetV2 } : styles), [profileV2Active]);');
    const modals = src.slice(src.indexOf('{/* Auto-Cleanup Days Selection Modal */}'), src.indexOf('</SafeAreaView>'));
    expect(modals).not.toMatch(/(?<![A-Za-z0-9_])styles\./);
    // 21 settings sheets + the v2 name sheet the level card opens (9 Oct).
    expect((modals.match(/\.\.\.sheetFrame/g) ?? []).length).toBe(22);
    expect((modals.match(/<OptionCheck selected=\{isSelected\} v2=\{profileV2Active\}/g) ?? []).length).toBe(10);
    // 10 option lists in the sheets (the 10th is Holo's rhythm in Notifications)
    // + the shared allergy chips helper above them.
    expect((modals.match(/\.\.\.optionFrame\(isSelected\)/g) ?? []).length).toBe(10);
    expect((src.match(/\.\.\.optionFrame\(isSelected\)/g) ?? []).length).toBe(11);
    expect(modals).toContain('testID="diet-sheet-avoid"');
    expect(modals).toContain('{renderAllergyOptions()}');
    expect(src).toContain('if (!profileV2Active) setShowDietTypeModal(false);');
    expect(src).toContain('if (profileV2Active) setShowDietTypeModal(false);');
  });

  it('Trainer: no deferred "Coming with Holo Sport" rows, and the keys are gone from every locale', () => {
    const src = read('screens/trainer/TrainerScreen.tsx');
    expect(src).not.toContain('deferred');
    expect(src).not.toContain('comingWithSport');
    for (const key of ['training', 'meal', 'feedback', 'nutrition']) expect(src).toContain(`key: '${key}'`);
    for (const key of ['activity', 'weight', 'sleep']) expect(src).not.toContain(`key: '${key}'`);
    const dir = path.join(__dirname, '../../../i18n/locales');
    for (const f of fs.readdirSync(dir)) {
      const scopes = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).trainer?.scopes ?? {};
      for (const k of ['comingWithSport', 'activity', 'activityBody', 'weight', 'weightBody', 'sleep', 'sleepBody']) expect(scopes).not.toHaveProperty(k);
    }
  });

  it('Trainer: name consent sits above Connect with {{name}}, EN and UA', () => {
    const src = read('screens/trainer/TrainerScreen.tsx');
    expect(src).toContain('testID="trainer-name-consent"');
    expect(src).toContain("t('trainer.connect.nameConsent'");
    expect(src).toContain("t('trainer.connect.action'");
    expect(src).toContain('trainerLinkShareName');
    const en = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../i18n/locales/en.json'), 'utf8'));
    const ua = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../i18n/locales/ua.json'), 'utf8'));
    expect(en.trainer.connect.nameConsent).toBe('{{name}} will see your name: {{fullName}}.');
    expect(ua.trainer.connect.nameConsent).toBe("Тренер бачитиме ваше ім'я: {{fullName}}.");
  });
});

describe('trainerLinkShareName', () => {
  it('keeps a real name and drops email / User placeholders', () => {
    const { trainerLinkShareName } = require('../../../screens/trainer/trainerLinkShareName');
    expect(trainerLinkShareName('Olena P.')).toBe('Olena P.');
    expect(trainerLinkShareName('User')).toBe('');
    expect(trainerLinkShareName('olena@example.com')).toBe('');
    expect(trainerLinkShareName('  ')).toBe('');
  });
});

