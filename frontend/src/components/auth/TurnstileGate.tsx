/**
 * The invisible Turnstile widget for iOS and Android (see
 * services/captcha/turnstile.ts). A 1×1 transparent WebView kept mounted with
 * the login screen, so the script is loaded before the first tap and a token
 * takes one challenge rather than a page load. Renders nothing without a site key.
 *
 * The WebView mounts once the login screen has settled, not with it: starting
 * WebKit in the same frame as the screen and its video hung the main thread for
 * over 2 s on 2 GB devices. A token asked for earlier mounts it at once; the
 * controller waits for the widget's ready message either way.
 */

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  TURNSTILE_ORIGIN,
  TurnstileController,
  parseTurnstileMessage,
  turnstileHtml,
  turnstileSiteKey,
  type CaptchaHandle,
} from '@/services/captcha/turnstile';

// react-native-webview@14 intersects IOS∩Android∩Windows props, which collapses
// to `never` under tsc; cast keeps the runtime component and the methods we use.
type WebViewHandle = { injectJavaScript: (script: string) => void };

/** WebKit starts this long after the screen mounts (then on the next idle frame), past the video's first frames. */
const MOUNT_DELAY_MS = 1200;
const WebView = RNWebView as unknown as React.ComponentType<{
  ref?: React.Ref<WebViewHandle | null>;
  source: { html: string; baseUrl: string };
  originWhitelist: string[];
  javaScriptEnabled: boolean;
  domStorageEnabled: boolean;
  onMessage: (event: WebViewMessageEvent) => void;
  onError: () => void;
  style: object;
}>;

export const TurnstileGate = forwardRef<CaptchaHandle>(function TurnstileGate(_props, ref) {
  const siteKey = turnstileSiteKey();
  const webRef = useRef<WebViewHandle>(null);
  const controller = useMemo(
    () => new TurnstileController(() => webRef.current?.injectJavaScript('window.holoExecute && window.holoExecute(); true;')),
    [],
  );
  const source = useMemo(() => ({ html: turnstileHtml(siteKey), baseUrl: TURNSTILE_ORIGIN }), [siteKey]);

  const [mounted, setMounted] = useState(false);

  useEffect(() => () => controller.dispose(), [controller]);

  useEffect(() => {
    if (!siteKey || mounted) return;
    let idleId: ReturnType<typeof requestIdleCallback> | undefined;
    const timer = setTimeout(() => {
      idleId = requestIdleCallback(() => setMounted(true));
    }, MOUNT_DELAY_MS);
    return () => {
      clearTimeout(timer);
      if (idleId !== undefined) cancelIdleCallback(idleId);
    };
  }, [siteKey, mounted]);

  useImperativeHandle(ref, () => ({
    getToken: () => {
      if (!siteKey) return Promise.resolve(null);
      setMounted(true);
      return controller.getToken();
    },
  }), [controller, siteKey]);

  if (!siteKey || !mounted) return null;

  const onMessage = (event: WebViewMessageEvent) => {
    const msg = parseTurnstileMessage(event.nativeEvent.data);
    if (msg) controller.handle(msg);
  };

  return (
    <View style={styles.host} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="turnstile-gate">
      <WebView
        ref={webRef}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        onMessage={onMessage}
        onError={() => controller.handle({ type: 'error', code: 'webview_error' })}
        style={styles.web}
      />
    </View>
  );
});

// Off-screen in effect, not in layout: a WebView with no size or outside the
// window may be paused by the OS, and the widget would never answer.
const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  web: { width: 1, height: 1, backgroundColor: 'transparent' },
});
