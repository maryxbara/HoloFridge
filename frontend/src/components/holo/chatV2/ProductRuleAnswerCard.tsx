/**
 * Chat v2 answer for a staple the user described ("I always have water at
 * home", 13 Oct): the product as one row, and "Add rule", which opens Product
 * rules with that product's editor already on "Always at home". Nothing is
 * saved from the chat; the rule is written only when the user taps Save there.
 *
 * Shared by the free chat (which hands the tap to its `onAction`) and the
 * premium chat (which lets the card navigate itself).
 */
import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { AnswerActions, AnswerNote, AnswerRow } from './AnswerPrimitives';

const NS = 'holoFreeChat.v2.always_have';

export interface ProductRuleAnswerCardProps {
  /** Catalog id when the engine recognised the product, null for the user's own wording. */
  productKey: string | null;
  /** English catalog name, or the user's wording for a product we do not stock. */
  name: string;
  /** Overrides the card's own navigation (the free chat routes every tap through one handler). */
  onAddRule?: () => void;
  testID?: string;
}

/** Where "Add rule" goes: Product rules, with this product's editor open and the switch on. */
export function productRuleRoute(productKey: string | null, name: string) {
  return ['ProductSizes', { prefill: { productKey, name, alwaysHave: true } }] as const;
}

export const ProductRuleAnswerCard: React.FC<ProductRuleAnswerCardProps> = ({ productKey, name, onAddRule, testID = 'product-rule-answer' }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();

  const label = productKey ? t(`products.${productKey}`, { defaultValue: name }) : name;
  const addRule = () => {
    if (onAddRule) return onAddRule();
    const [screen, params] = productRuleRoute(productKey, name);
    navigation.navigate(screen, params);
  };

  return (
    <View testID={testID}>
      <AnswerRow emoji={resolveProductEmoji(name)} title={label} detail={t(`${NS}.row`)} divider={false} testID={`${testID}-row`} />
      <AnswerActions primary={{ label: t(`${NS}.add_rule`), onPress: addRule, testID: `${testID}-add` }} />
      <AnswerNote text={t(`${NS}.note`)} />
    </View>
  );
};

export default ProductRuleAnswerCard;
