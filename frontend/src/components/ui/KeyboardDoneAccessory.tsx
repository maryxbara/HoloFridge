/**
 * Mount points for the keyboard ✓ bar.
 *
 * The bar itself (and the live input inside it) lives in `KeyboardBar`, and it
 * only appears while a numeric field is being edited; this module only decides
 * where it is rendered:
 *  - Wrap the app once with <KeyboardProvider> (see App.tsx).
 *  - Render <GlobalKeyboardDone /> once, high in the tree, inside KeyboardProvider.
 *  - Inside a react-native <Modal>, render <KeyboardDoneBar /> instead: a modal is
 *    a separate native view hierarchy presented on top of the app, so the app-root
 *    bar is behind it and never visible while the modal is open.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardBar } from './KeyboardBar';

/**
 * Mount this ONCE, near the app root, inside <KeyboardProvider>. It shows the
 * ✓ bar above the keyboard for numeric fields on iOS and Android.
 */
export const GlobalKeyboardDone: React.FC = () => <KeyboardBar />;

/**
 * The same ✓ bar, for use inside a react-native <Modal>.
 *
 * A modal is presented in its own native view hierarchy on top of the app, so
 * the bar rendered at the app root is covered by it and a numeric field inside
 * the modal would have no way to be read or dismissed. Rendering this as a child
 * of the modal puts the bar back above the keyboard. `@/components/ui/Modal`
 * does it for every modal, so screens rarely need this directly.
 *
 * The app-root bar keeps rendering underneath; it is hidden behind the modal, and
 * for a translucent one the two sit in exactly the same place, so the user only
 * ever sees a single ✓ either way.
 */
export const KeyboardDoneBar: React.FC = () => {
  // Pinned to the bottom of the modal regardless of how the modal lays its
  // content out: the bar positions itself against the bottom edge of its
  // parent, then rides up with the keyboard.
  return (
    <View style={styles.barAnchor} pointerEvents="box-none">
      <KeyboardBar />
    </View>
  );
};

const styles = StyleSheet.create({
  barAnchor: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
});

export default GlobalKeyboardDone;
