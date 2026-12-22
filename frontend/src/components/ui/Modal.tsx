/**
 * Modal (keyboard-aware)
 *
 * Drop-in replacement for react-native's `Modal`. Identical behaviour and props,
 * with one addition: it renders the ✓ "Done" bar above the keyboard for the
 * fields inside it.
 *
 * The app's Done bar lives at the app root (`GlobalKeyboardDone`), but a modal is
 * presented in its own native view hierarchy on top of the app, so that bar is
 * behind the modal and invisible while it is open — leaving numeric keyboards
 * (which have no return key) with no way to be dismissed. Importing `Modal` from
 * here instead of from 'react-native' is all a screen needs to do.
 */

import React from 'react';
import { Modal as RNModal } from 'react-native';
import { KeyboardDoneBar } from './KeyboardDoneAccessory';

export type ModalProps = React.ComponentProps<typeof RNModal>;

export const Modal: React.FC<ModalProps> = ({ children, ...props }) => (
  <RNModal {...props}>
    {children}
    <KeyboardDoneBar />
  </RNModal>
);

export default Modal;
