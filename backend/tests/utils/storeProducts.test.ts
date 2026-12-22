import { getStoreProductId, parseStoreProductId } from '../../src/utils/storeProducts';

describe('parseStoreProductId', () => {
  it.each([
    ['standard', 'monthly'],
    ['standard', 'yearly'],
    ['premium', 'monthly'],
    ['premium', 'yearly'],
  ])('reads %s %s back from the id a purchase is checked against', (planId, billingInterval) => {
    expect(parseStoreProductId(getStoreProductId(planId, billingInterval))).toEqual({ planId, billingInterval });
  });

  it.each([
    [null],
    [''],
    ['com.holofridge.app.free.monthly'],
    ['com.holofridge.app.family.yearly'],
    ['com.holofridge.app.premium.weekly'],
    ['premium_monthly'],
    ['com.other.app.premium.yearly'],
  ])('maps %p to no plan', (productId) => {
    expect(parseStoreProductId(productId)).toBeNull();
  });
});
