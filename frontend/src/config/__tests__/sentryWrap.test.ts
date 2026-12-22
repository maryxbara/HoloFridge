/**
 * The app root is wrapped by Sentry, and its touch breadcrumbs name the tapped
 * component without its text: a label such as "Mon 1850 kcal" never leaves the
 * device.
 */

import fs from 'fs';
import path from 'path';

const mockWrap = jest.fn((Root: unknown) => Root);
const mockInit = jest.fn();
jest.mock('@sentry/react-native', () => ({
  wrap: (...args: unknown[]) => mockWrap(...(args as [unknown])),
  init: (...args: unknown[]) => mockInit(...args),
  reactNavigationIntegration: () => ({ registerNavigationContainer: jest.fn() }),
}));

import { scrubTouchBreadcrumb, wrapRoot } from '@/config/sentry';

it('wraps the root without reading text or rage-tap labels', () => {
  const Root = () => null;
  expect(wrapRoot(Root)).toBe(Root);
  expect(mockWrap).toHaveBeenCalledWith(Root, {
    touchEventBoundaryProps: { extractTextFromChildren: false, enableRageTapDetection: false },
  });
});

it('App.tsx exports the wrapped App', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'App.tsx'), 'utf8');
  expect(src).toMatch(/^export default wrapRoot\(App\);$/m);
  expect(src).not.toMatch(/export default function App/);
});

it('a touch breadcrumb keeps the component and drops the label', () => {
  const crumb = scrubTouchBreadcrumb({
    category: 'touch',
    type: 'user',
    level: 'info',
    message: 'Touch event within element: Mon 1850 kcal',
    data: { path: [{ name: 'TouchableOpacity', label: 'Mon 1850 kcal', file: 'KcalWeek.tsx' }, { name: 'KcalWeek', label: '72.4 kg' }] },
  });
  expect(crumb.message).toBe('Touch event within element: TouchableOpacity (KcalWeek.tsx)');
  expect(crumb.data).toEqual({ path: [{ name: 'TouchableOpacity', file: 'KcalWeek.tsx' }, { name: 'KcalWeek' }] });
  expect(JSON.stringify(crumb)).not.toMatch(/1850|72\.4/);
});

it('leaves other breadcrumbs as they are', () => {
  const nav = { category: 'navigation', message: 'Recipes', data: { to: 'Recipes' } };
  expect(scrubTouchBreadcrumb(nav)).toBe(nav);
});
