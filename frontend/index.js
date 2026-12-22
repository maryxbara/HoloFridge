import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';
import App from './App';

registerRootComponent(App);

// Holo upgrade S12: Android App Widgets render headlessly from the on-device
// snapshot (src/widgets/phone). Registered here, outside the React tree, so a
// launcher refresh works without the app being open. iOS uses WidgetKit.
if (Platform.OS === 'android') {
  try {
    const { registerWidgetTaskHandler } = require('react-native-android-widget');
    const { widgetTaskHandler } = require('./src/widgets/phone/android/taskHandler');
    registerWidgetTaskHandler(widgetTaskHandler);
  } catch {
    // Expo Go has no widget module; dev clients and store builds do.
  }
}
