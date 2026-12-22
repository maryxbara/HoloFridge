/**
 * "Add products" (board S-AddSheet): photograph the fridge, scan a barcode,
 * scan a receipt, or type / say it. Each opens the flow the app already has;
 * the inventory limit and Premium gates stay inside those flows.
 */
import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { LuxSheet, SheetOption, useLux } from './kit';

export const AddProductsSheet: React.FC<{ visible: boolean; onClose: () => void; testID?: string }> = ({ visible, onClose, testID = 'add-products' }) => {
  const { t } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const go = (route: string, params?: object) => {
    onClose();
    // After the sheet's slide-out, so the next screen does not open under it.
    setTimeout(() => navigation.navigate(route, params), 180);
  };
  return (
    <LuxSheet visible={visible} onClose={onClose} title={t('fridgeV2.add.title')} subtitle={t('fridgeV2.add.subtitle')} testID={testID}>
      <SheetOption icon="camera" title={t('fridgeV2.add.photo')} detail={t('fridgeV2.add.photo_d')} onPress={() => go('AddItem', { mode: 'multi' })} testID={`${testID}-photo`} />
      <SheetOption icon="scan" title={t('fridgeV2.add.barcode')} detail={t('fridgeV2.add.barcode_d')} onPress={() => go('AddItem', { mode: 'barcode' })} testID={`${testID}-barcode`} />
      <SheetOption icon="box" title={t('fridgeV2.add.receipt')} detail={t('fridgeV2.add.receipt_d')} onPress={() => go('AddItem', { mode: 'receipt' })} testID={`${testID}-receipt`} />
      <SheetOption icon="box" title={t('fridgeV2.add.usuals')} detail={t('fridgeV2.add.usuals_d')} onPress={() => go('QuickFridge', { from: 'fridge' })} testID={`${testID}-usuals`} />
      <SheetOption icon="pen" title={t('fridgeV2.add.say')} detail={t('fridgeV2.add.say_d')} onPress={() => go('HoloVoice')} testID={`${testID}-say`} />
      <TouchableOpacity onPress={() => go('AddManualSelect')} accessibilityRole="button" testID={`${testID}-list`} style={{ paddingVertical: 16, alignItems: 'center' }}>
        <Text style={{ color: p.tealSoft, fontSize: 14, fontWeight: '600' }}>{t('fridgeV2.add.list')}</Text>
      </TouchableOpacity>
    </LuxSheet>
  );
};
