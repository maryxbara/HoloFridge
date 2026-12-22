/**
 * "All settings" page (profile-v3-04-all-settings): back chevron, search field,
 * grouped rows; search filters rows by label / value / keywords and hides empty
 * groups; a row press and a switch reach the handlers the Profile passed in.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && Object.keys(opts).length ? `${key}:${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', card: '#111', cardBorder: '#222', divider: '#333', surface: '#121212', background: '#0A0A0A', critical: '#FF6B6B' },
    shadows: { level1: {} },
  }),
}));
jest.mock('@expo/vector-icons', () => {
  const { Text } = require('react-native');
  return { Ionicons: ({ name }: { name: string }) => <Text>{name}</Text> };
});

import { AllSettingsList, filterGroups, type SettingsGroupSpec } from '../AllSettingsList';

const groups = (onCountry: () => void, onSwitch: (v: boolean) => void): SettingsGroupSpec[] => [
  {
    key: 'kitchen',
    label: 'Kitchen',
    rows: [
      { id: 'country', label: 'Country', value: 'United Kingdom', icon: 'globe-outline', onPress: onCountry },
      { id: 'currency', label: 'Currency', value: 'EUR', icon: 'cash-outline', onPress: () => {}, keywords: ['€'] },
    ],
  },
  {
    key: 'plans_lists',
    label: 'Plans & lists',
    rows: [{ id: 'home_details', label: 'Details on Home Screen', icon: 'phone-portrait-outline', switchValue: true, onSwitch }],
  },
];

const ids = (r: TestRenderer.ReactTestRenderer, prefix: string) =>
  Array.from(new Set(r.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith(prefix) && !n.props.testID.endsWith('-switch')).map((n) => n.props.testID as string)));

describe('filterGroups', () => {
  const g = groups(() => {}, () => {});
  it('empty query keeps every group and row', () => {
    expect(filterGroups(g, '  ').map((x) => x.rows.length)).toEqual([2, 1]);
  });
  it('matches label, value and keywords case-insensitively and drops empty groups', () => {
    expect(filterGroups(g, 'kingdom').map((x) => x.rows.map((r) => r.id))).toEqual([['country']]);
    expect(filterGroups(g, '€').map((x) => x.rows.map((r) => r.id))).toEqual([['currency']]);
    expect(filterGroups(g, 'HOME').map((x) => x.key)).toEqual(['plans_lists']);
    expect(filterGroups(g, 'zzz')).toEqual([]);
  });
});

describe('AllSettingsList', () => {
  it('renders header, search, groups and rows; back and row press call through', () => {
    const onBack = jest.fn();
    const onCountry = jest.fn();
    const onSwitch = jest.fn();
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(<AllSettingsList groups={groups(onCountry, onSwitch)} query="" onQuery={() => {}} onBack={onBack} />);
    });
    expect(ids(r, 'all-settings-group-')).toEqual(['all-settings-group-kitchen', 'all-settings-group-plans_lists']);
    expect(ids(r, 'all-settings-row-')).toEqual(['all-settings-row-country', 'all-settings-row-currency', 'all-settings-row-home_details']);
    const search = r.root.findAll((n) => n.props.testID === 'all-settings-search')[0];
    expect(search.props.placeholder).toBe('profileV2.allSettings.search');

    act(() => r.root.findAll((n) => n.props.testID === 'all-settings-back' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(onBack).toHaveBeenCalledTimes(1);
    act(() => r.root.findAll((n) => n.props.testID === 'all-settings-row-country' && typeof n.props.onPress === 'function')[0].props.onPress());
    expect(onCountry).toHaveBeenCalledTimes(1);
    const sw = r.root.findAll((n) => n.props.testID === 'all-settings-row-home_details-switch' && typeof n.props.onValueChange === 'function')[0];
    act(() => sw.props.onValueChange(false));
    expect(onSwitch).toHaveBeenCalledWith(false);
  });

  it('search narrows the rows, hides the footer, and shows the empty line when nothing matches', () => {
    let r!: TestRenderer.ReactTestRenderer;
    const { Text } = require('react-native');
    act(() => {
      r = TestRenderer.create(<AllSettingsList groups={groups(() => {}, () => {})} query="eur" onQuery={() => {}} onBack={() => {}} footer={<Text testID="footer-x">x</Text>} />);
    });
    expect(ids(r, 'all-settings-row-')).toEqual(['all-settings-row-currency']);
    expect(r.root.findAll((n) => n.props.testID === 'footer-x')).toHaveLength(0);
    act(() => {
      r.update(<AllSettingsList groups={groups(() => {}, () => {})} query="nothing" onQuery={() => {}} onBack={() => {}} footer={<Text testID="footer-x">x</Text>} />);
    });
    expect(ids(r, 'all-settings-row-')).toEqual([]);
    expect(ids(r, 'all-settings-empty')).toEqual(['all-settings-empty']);
    act(() => {
      r.update(<AllSettingsList groups={groups(() => {}, () => {})} query="" onQuery={() => {}} onBack={() => {}} footer={<Text testID="footer-x">x</Text>} />);
    });
    expect(r.root.findAll((n) => n.props.testID === 'footer-x').length).toBeGreaterThan(0);
  });
});
