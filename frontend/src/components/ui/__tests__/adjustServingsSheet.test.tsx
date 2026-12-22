/**
 * AdjustServingsSheet — the recipe page's "Adjust Servings", shared with the
 * Update inventory preview: − and + stay inside the limits, Reset shows only
 * while the value differs from the original, Done closes.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { AdjustServingsSheet } from '../AdjustServingsSheet';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#aaa', deepTurquoise: '#23827A', whiteGlacier: '#F7FAFA', charcoal: '#1E1E1E' },
  }),
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

jest.mock('@/components/ui/Modal', () => ({ Modal: ({ children }: { children: React.ReactNode }) => children }));

function render(props: Partial<React.ComponentProps<typeof AdjustServingsSheet>>) {
  const onChange = jest.fn();
  const onClose = jest.fn();
  let r: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<AdjustServingsSheet visible value={1} onChange={onChange} onClose={onClose} {...props} />);
  });
  const press = (id: string) => act(() => r!.root.findByProps({ testID: id }).props.onPress());
  const texts = () => r!.root.findAll((n) => typeof n.type === 'string' && n.type === 'Text').map((n) => n.props.children);
  return { onChange, onClose, press, texts };
}

describe('AdjustServingsSheet', () => {
  it('steps within min and max', () => {
    const low = render({ value: 1, min: 1, max: 20 });
    low.press('servings-minus');
    expect(low.onChange).toHaveBeenLastCalledWith(1);
    low.press('servings-plus');
    expect(low.onChange).toHaveBeenLastCalledWith(2);

    const high = render({ value: 20, min: 1, max: 20 });
    high.press('servings-plus');
    expect(high.onChange).toHaveBeenLastCalledWith(20);
  });

  it('shows the original and Reset only while the value differs, and Done closes', () => {
    const onReset = jest.fn();
    const changed = render({ value: 6, original: 4, onReset });
    expect(changed.texts().flat()).toContain('recipeDetailScreen.resetServings');
    changed.press('servings-done');
    expect(changed.onClose).toHaveBeenCalledTimes(1);

    const same = render({ value: 4, original: 4, onReset });
    expect(same.texts().flat()).not.toContain('recipeDetailScreen.resetServings');
    const none = render({ value: 3 });
    expect(none.texts().flat()).not.toContain('recipeDetailScreen.resetServings');
  });
});
