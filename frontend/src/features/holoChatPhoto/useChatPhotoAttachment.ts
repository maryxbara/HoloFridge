/**
 * A photo attached to a chat question (mockup `chat-04-dieting-photo`).
 *
 * The composer's camera button no longer jumps into the photo-meal flow; it
 * offers "Take photo" / "Choose from library", and the picture waits in the
 * composer until the user sends their question. On send the screen calls
 * `upload()` — the same signed meal-photo upload the photo screen uses, so the
 * same gates apply (Premium, consent, quota) and the same alerts explain a
 * refusal — then sends the question with `photo: { path }`.
 *
 * Nothing here analyses or logs anything; the server answers in chat and the
 * meal is logged only when the user taps the card's button.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from '@/kcal/photoApi';
import { holoAlert } from '@/store/useHoloPromptStore';
import { WIDGET_ACTIONS } from '@/widgets/links';

export interface ChatPhotoAttachment {
  uri: string;
  width?: number;
  height?: number;
}

/**
 * How long after a Holo prompt's button tap its native modal is reliably gone.
 * The prompt runs `onPress` as soon as its close animation ends, but the
 * modal's view controller is still being dismissed then, and iOS will not
 * present the system picker over a modal that is on its way out — the library
 * sheet simply never appeared. The camera only worked because the permission
 * request happened to wait long enough.
 */
const PROMPT_CLOSE_MS = 350;

function afterPromptClosed(run: () => void | Promise<void>): void {
  setTimeout(() => void run(), PROMPT_CLOSE_MS);
}

export function useChatPhotoAttachment() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [attachment, setAttachment] = useState<ChatPhotoAttachment | null>(null);

  const keep = useCallback((result: ImagePicker.ImagePickerResult) => {
    const asset = result.canceled ? null : result.assets[0];
    if (asset?.uri) setAttachment({ uri: asset.uri, width: asset.width, height: asset.height });
  }, []);

  const take = useCallback(async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      holoAlert(t('photo.permission'));
      return;
    }
    keep(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 }));
  }, [keep, t]);

  const chooseFromLibrary = useCallback(async () => {
    keep(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 }));
  }, [keep]);

  /** The camera button: asks which, then holds the picture in the composer. */
  const pick = useCallback(() => {
    holoAlert(t('holoChatV2.photo.attachTitle'), t('holoChatV2.photo.attachMessage'), [
      { text: t('photo.shutter'), onPress: () => afterPromptClosed(take) },
      { text: t('photo.library'), onPress: () => afterPromptClosed(chooseFromLibrary) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }, [chooseFromLibrary, t, take]);

  const clear = useCallback(() => setAttachment(null), []);

  /**
   * Upload the held picture. `null` means it did not go: the user has already
   * been told why with the photo screen's own alerts, and the attachment stays
   * in the composer so a retry is one tap.
   */
  const upload = useCallback(async (): Promise<{ path: string } | null> => {
    if (!attachment) return null;
    const size = attachment.width && attachment.height ? { width: attachment.width, height: attachment.height } : undefined;
    const up = await uploadPhoto(attachment.uri, size);
    if (up.ok) return { path: up.data.path };
    if (up.reason === 'locked') WIDGET_ACTIONS.seePlans(navigation, 'premium', 'kcal');
    else if (up.reason === 'consent') holoAlert(t('photo.consent'), undefined, [{ text: t('common.ok'), onPress: () => navigation.navigate('AIConsent') }]);
    else if (up.reason === 'limit') holoAlert(t('photo.limit'));
    else holoAlert(t('photo.failed'), t('error.provider'));
    return null;
  }, [attachment, navigation, t]);

  return { attachment, pick, clear, upload };
}
