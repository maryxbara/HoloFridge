/**
 * Headless Android widget task (S12). Registered from index.js so a launcher
 * refresh works without the React tree. Renders from the on-device snapshot.
 */

import type { WidgetTaskHandler } from 'react-native-android-widget';
import { loadWidgetBundle, renderAndroidWidget } from './render';

export const widgetTaskHandler: WidgetTaskHandler = async ({ widgetInfo, widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED') return;
  const bundle = await loadWidgetBundle();
  renderWidget(renderAndroidWidget(widgetInfo.widgetName, widgetInfo, bundle));
};
