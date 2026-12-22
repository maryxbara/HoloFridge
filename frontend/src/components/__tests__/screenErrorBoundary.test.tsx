/**
 * A crash stays on its screen. The screen shows Holo's calm line and Try again,
 * the error reaches Sentry with the screen's name, and Try again renders the
 * screen afresh. Every tab and every stack screen is wrapped.
 */

import fs from 'fs';
import path from 'path';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

const mockCapture = jest.fn();
jest.mock('../../config/sentry', () => ({ captureException: (...args: unknown[]) => mockCapture(...args) }));
jest.mock('../../utils/clearStuckLoadingStates', () => ({ clearStuckLoadingStates: jest.fn() }));
jest.mock('../../i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', deepTurquoise: '#23827A', whiteGlacier: '#F7FAFA', gold: '#FFD700', background: '#0A0A0A' },
    shadows: { level1: {}, glowTurquoise: {} },
  }),
}));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));

import { ScreenErrorBoundary, stackGoBack } from '@/components/ScreenErrorBoundary';

let broken = true;
function Recipes() {
  if (broken) throw new Error('boom');
  return <Text>recipes</Text>;
}

const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

beforeEach(() => {
  broken = true;
  mockCapture.mockClear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

it('shows the calm line and Try again instead of the screen, and tells Sentry which screen', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<ScreenErrorBoundary name="Recipes"><Recipes /></ScreenErrorBoundary>);
  });
  expect(r.root.findByProps({ testID: 'screen-error-fallback' })).toBeTruthy();
  expect(texts(r)).toEqual(expect.arrayContaining(['errors.screenCalm', 'errors.tryAgain']));
  expect(texts(r).join(' ')).not.toContain('boom');
  expect(mockCapture).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }), expect.objectContaining({ errorBoundary: true, screen: 'Recipes' }));
});

it('Try again renders the screen again', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<ScreenErrorBoundary name="Recipes"><Recipes /></ScreenErrorBoundary>);
  });
  broken = false;
  const retry = r.root.findAll((n) => typeof n.props.onPress === 'function')[0];
  act(() => retry.props.onPress());
  expect(texts(r)).toEqual(['recipes']);
});

it('on a tab there is no Go back: the tab bar is still there', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<ScreenErrorBoundary name="Recipes"><Recipes /></ScreenErrorBoundary>);
  });
  expect(texts(r)).not.toContain('errors.goBack');
});

it('on a stack screen a quiet Go back sits under Try again and leaves the screen', () => {
  const onGoBack = jest.fn();
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<ScreenErrorBoundary name="RecipeDetail" onGoBack={onGoBack}><Recipes /></ScreenErrorBoundary>);
  });
  const labels = texts(r);
  expect(labels.indexOf('errors.goBack')).toBeGreaterThan(labels.indexOf('errors.tryAgain'));
  const goBack = r.root.findAll((n) => n.props.title === 'errors.goBack' && typeof n.props.onPress === 'function')[0];
  expect(goBack.props.variant).toBe('ghost');
  act(() => goBack.props.onPress());
  expect(onGoBack).toHaveBeenCalledTimes(1);
});

describe('where Go back goes', () => {
  const nav = (canGoBack: boolean) => ({ canGoBack: () => canGoBack, goBack: jest.fn(), dispatch: jest.fn() });

  it('back, when there is a screen to go back to', () => {
    const n = nav(true);
    stackGoBack('RecipeDetail', n)!();
    expect(n.goBack).toHaveBeenCalled();
    expect(n.dispatch).not.toHaveBeenCalled();
  });

  it("to the tabs with popTo('Main') when there is none", () => {
    const n = nav(false);
    stackGoBack('KcalDay', n)!();
    expect(n.goBack).not.toHaveBeenCalled();
    expect(n.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP_TO', payload: expect.objectContaining({ name: 'Main' }) }));
  });

  it('none on Main itself, whose tabs have their own boundaries', () => {
    expect(stackGoBack('Main', nav(true))).toBeUndefined();
  });

  it.each(['LanguageSelection', 'PrivacyConsent', 'Onboarding', 'Login', 'SetNewPassword'])('none on %s as the first screen, so it cannot skip ahead to the tabs', (name) => {
    expect(stackGoBack(name, nav(false))).toBeUndefined();
    expect(stackGoBack(name, nav(true))).toBeDefined();
  });

  it('the stack layout passes it, the tab layout does not', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', 'RootNavigator.tsx'), 'utf8');
    expect(src).toMatch(/renderStackLayout = [\s\S]*?onGoBack=\{stackGoBack\(route\.name, navigation\)\}/);
    const tabLayout = src.match(/renderTabLayout = [\s\S]*?\n\);/)![0];
    expect(tabLayout).toContain('<ScreenErrorBoundary name={route.name}>');
    expect(tabLayout).not.toContain('onGoBack');
  });
});

it('a crash in one screen leaves its neighbour running', () => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <>
        <ScreenErrorBoundary name="Recipes"><Recipes /></ScreenErrorBoundary>
        <ScreenErrorBoundary name="ShoppingList"><Text>shopping</Text></ScreenErrorBoundary>
      </>,
    );
  });
  expect(texts(r)).toContain('shopping');
  expect(texts(r).filter((s) => s === 'errors.screenCalm')).toHaveLength(1);
});

it('every tab and every stack screen is wrapped', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'navigation', 'RootNavigator.tsx'), 'utf8');
  expect(src).toMatch(/<Tab\.Navigator[^>]*screenLayout=\{renderTabLayout\}/);
  expect(src).toMatch(/<Stack\.Navigator[^>]*screenLayout=\{renderStackLayout\}/);
  expect(src).toMatch(/renderTabLayout = [\s\S]*?<ScreenErrorBoundary name=\{route\.name\}>/);
  expect(src).toMatch(/renderStackLayout = [\s\S]*?<ScreenErrorBoundary name=\{route\.name\}/);
  expect(src.match(/screenLayout=/g)).toHaveLength(2);
});

it('the copy is in every locale, periods only', () => {
  const dir = path.join(__dirname, '..', '..', 'i18n', 'locales');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  expect(files).toHaveLength(15);
  for (const file of files) {
    const line: string = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).errors.screenCalm;
    expect([file, typeof line]).toEqual([file, 'string']);
    expect(line).not.toContain('!');
    expect(line.trim().endsWith('.')).toBe(true);
    const goBack: string = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).errors.goBack;
    expect([file, typeof goBack]).toEqual([file, 'string']);
    expect(goBack).not.toContain('!');
  }
});
