# Android-iOS Parity Checklist

## Overview
This checklist ensures the Holo Fridge app behaves identically on Android and iOS devices.

---

## P0 Critical - Login/Auth Flow

### Login Screen
- [ ] Email input field accepts taps and opens keyboard
- [ ] Password input field accepts taps and opens keyboard
- [ ] Cursor moves correctly in both fields
- [ ] Backspace works correctly
- [ ] Password masking works (dots shown)
- [ ] Show/hide password toggle works
- [ ] Form submit button works
- [ ] OAuth buttons (Apple, Google) are tappable
- [ ] Guest mode button works
- [ ] Create account flow works
- [ ] Forgot password flow works

---

## Visual Parity Checklist

### Shadows
- [ ] Card shadows appear correctly (using elevation on Android)
- [ ] Button shadows match iOS appearance
- [ ] Tab bar shadow is visible and subtle
- [ ] Modal shadows appear correctly

### Borders
- [ ] Card borders are visible and consistent
- [ ] Input field borders match iOS
- [ ] Button borders render correctly
- [ ] Hairline borders use StyleSheet.hairlineWidth

### Blur/Glassmorphism
- [ ] Tab bar has frosted glass effect (fallback on Android)
- [ ] Cards have glassmorphic appearance
- [ ] Modal backgrounds have appropriate blur/opacity

### Typography
- [ ] Font sizes match across platforms
- [ ] Font weights render correctly (400, 500, 600, 700)
- [ ] Line heights are consistent
- [ ] Letter spacing matches

### Colors
- [ ] Theme colors match (light/dark mode)
- [ ] Accent colors are consistent
- [ ] Text colors have proper contrast
- [ ] Background gradients render correctly

---

## Functional Parity Checklist

### Touch Handling
- [ ] All TouchableOpacity components respond to taps
- [ ] Press states (opacity change) work correctly
- [ ] Long press for selection mode works
- [ ] Swipe gestures work in ScrollViews
- [ ] Pull-to-refresh works

### TextInputs (All Screens)
- [ ] Login screen inputs work
- [ ] Search inputs work (Home, Recipes)
- [ ] Filter inputs work
- [ ] Profile edit inputs work
- [ ] Holo chat input works
- [ ] Add item form inputs work

### Modals/Sheets
- [ ] Filter modals open and close correctly
- [ ] Date picker modal works
- [ ] Language selection modal works
- [ ] Delete confirmation modals work
- [ ] Backdrop tap dismisses modals

### Navigation
- [ ] Tab bar navigation works
- [ ] Stack navigation (push/pop) works
- [ ] Android back button exits selection mode first
- [ ] Android back button navigates back correctly
- [ ] Deep linking works

### Keyboard Behavior
- [ ] Keyboard opens when tapping inputs
- [ ] Keyboard dismisses on scroll (where configured)
- [ ] KeyboardAvoidingView works correctly
- [ ] Tab bar hides when keyboard is visible (Android)

### Date/Time Pickers
- [ ] Date picker opens correctly
- [ ] Date selection works
- [ ] Clear date button works
- [ ] Done/Cancel buttons work

### Selection Mode
- [ ] Long press activates selection mode
- [ ] Items can be selected/deselected
- [ ] Selection count updates
- [ ] Bulk actions work
- [ ] Exit selection mode works

---

## Screen-by-Screen Checklist

### Home Screen
- [ ] Category cards are tappable
- [ ] Item cards are tappable
- [ ] Search works
- [ ] Filters work
- [ ] Pull-to-refresh works
- [ ] Selection mode works

### Recipes Screen
- [ ] Recipe cards are tappable
- [ ] Search input works
- [ ] Filter chips work
- [ ] Tab switching works
- [ ] Pull-to-refresh works

### Recipe Detail Screen
- [ ] All buttons are tappable
- [ ] Favorite toggle works
- [ ] Share button works
- [ ] Ingredient list scrolls
- [ ] Instructions scroll

### Holo Screen
- [ ] Chat input works
- [ ] Send button works
- [ ] Voice button works
- [ ] Quick reply chips work
- [ ] Message list scrolls

### Profile Screen
- [ ] All settings toggles work
- [ ] Language selector works
- [ ] Theme toggle works
- [ ] Logout button works

### Scan Screen
- [ ] Camera permissions work
- [ ] Photo capture works
- [ ] Barcode scanning works
- [ ] Receipt scanning works

### Shopping List Screen
- [ ] Items are tappable
- [ ] Checkboxes work
- [ ] Add item works
- [ ] Delete item works

---

## Performance Checklist

- [ ] No jank in list scrolling
- [ ] Animations are smooth (60fps)
- [ ] No memory leaks
- [ ] App doesn't crash on navigation
- [ ] Images load correctly

---

## Test Commands

```bash
# Clean build for Android
cd frontend
rm -rf node_modules
npm install
npx expo run:android --device

# Clean build for iOS
cd frontend
rm -rf node_modules
npm install
npx expo run:ios --device
```

---

## Known Platform Differences (Acceptable)

1. **Blur Effect**: iOS uses native BlurView, Android uses semi-transparent fallback
2. **Haptic Feedback**: iOS uses impactAsync, Android uses selectionAsync
3. **Date Picker Display**: iOS uses spinner, Android uses default native picker
4. **Keyboard Events**: iOS uses keyboardWillShow/Hide, Android uses keyboardDidShow/Hide
5. **Shadow Rendering**: iOS uses shadow* properties, Android uses elevation

---

## Verification Sign-off

| Platform | Tester | Date | Status |
|----------|--------|------|--------|
| iOS Simulator | | | |
| iOS Device | | | |
| Android Emulator | | | |
| Android Device | | | |
