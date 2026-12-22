import { classifyStorage } from '../storageClassifier';

describe('storageClassifier', () => {
  it('is the same file as the server copy', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    const path = require('path');
    const client = fs.readFileSync(path.join(__dirname, '../storageClassifier.ts'), 'utf8');
    const server = fs.readFileSync(path.join(__dirname, '../../../../backend/src/storage/classify.ts'), 'utf8');
    expect(client).toBe(server);
  });

  it('runs on the app runtime', () => {
    expect(classifyStorage({ name: 'Заморожена броколі', productLocation: 'fridge' }).location).toBe('freezer');
    expect(classifyStorage({ name: 'Варення', userLocation: 'pantry' })).toMatchObject({
      location: 'pantry',
      source: 'user',
      suggestedLocation: null,
    });
  });
});
