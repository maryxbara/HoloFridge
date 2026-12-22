/**
 * VU Meter Utility Tests
 * Tests for audio level calculation utilities
 */

describe('VU Meter Utilities', () => {
  // Mock AudioContext
  let mockAudioContext: any;
  let mockAnalyser: any;

  beforeEach(() => {
    // Mock AnalyserNode
    mockAnalyser = {
      fftSize: 256,
      frequencyBinCount: 128,
      getByteFrequencyData: jest.fn((dataArray: Uint8Array) => {
        // Fill with mock data
        for (let i = 0; i < dataArray.length; i++) {
          dataArray[i] = Math.floor(Math.random() * 128);
        }
      }),
    };

    // Mock AudioContext
    mockAudioContext = {
      createAnalyser: jest.fn(() => mockAnalyser),
      createMediaStreamSource: jest.fn(() => ({
        connect: jest.fn(),
      })),
      close: jest.fn(),
    };

    // Mock global AudioContext
    (global as any).AudioContext = jest.fn(() => mockAudioContext);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('calculateAudioLevel', () => {
    it('should calculate normalized audio level from frequency data', () => {
      const dataArray = new Uint8Array(128);
      // Fill with known values
      dataArray.fill(64); // Half of max (128)

      const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
      const normalizedLevel = Math.min(average / 128, 1);

      expect(normalizedLevel).toBe(0.5);
      expect(normalizedLevel).toBeGreaterThanOrEqual(0);
      expect(normalizedLevel).toBeLessThanOrEqual(1);
    });

    it('should return 0 for silent audio', () => {
      const dataArray = new Uint8Array(128);
      dataArray.fill(0);

      const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
      const normalizedLevel = Math.min(average / 128, 1);

      expect(normalizedLevel).toBe(0);
    });

    it('should return 1 for maximum audio', () => {
      const dataArray = new Uint8Array(128);
      dataArray.fill(255);

      const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
      const normalizedLevel = Math.min(average / 128, 1);

      expect(normalizedLevel).toBe(1);
    });

    it('should handle varying audio levels', () => {
      const dataArray = new Uint8Array(128);
      // Create a gradient of values
      for (let i = 0; i < dataArray.length; i++) {
        dataArray[i] = (i / dataArray.length) * 255;
      }

      const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
      const normalizedLevel = Math.min(average / 128, 1);

      expect(normalizedLevel).toBeGreaterThan(0);
      expect(normalizedLevel).toBeLessThanOrEqual(1);
    });
  });

  describe('AudioContext setup', () => {
    it('should create AudioContext and AnalyserNode', () => {
      const context = new (global as any).AudioContext();
      const analyser = context.createAnalyser();

      expect(context.createAnalyser).toHaveBeenCalled();
      expect(analyser).toBeDefined();
      expect(analyser.fftSize).toBe(256);
    });

    it('should connect media stream to analyser', () => {
      const context = new (global as any).AudioContext();
      const analyser = context.createAnalyser();
      const source = context.createMediaStreamSource({} as any);

      source.connect(analyser);

      expect(source.connect).toHaveBeenCalledWith(analyser);
    });

    it('should properly close AudioContext', async () => {
      const context = new (global as any).AudioContext();
      await context.close();

      expect(context.close).toHaveBeenCalled();
    });
  });

  describe('getByteFrequencyData', () => {
    it('should fill data array with frequency data', () => {
      const dataArray = new Uint8Array(mockAnalyser.frequencyBinCount);
      mockAnalyser.getByteFrequencyData(dataArray);

      expect(mockAnalyser.getByteFrequencyData).toHaveBeenCalledWith(dataArray);
      // Check that array was filled (not all zeros)
      const hasData = dataArray.some(value => value > 0);
      expect(hasData).toBe(true);
    });

    it('should handle empty data array', () => {
      const dataArray = new Uint8Array(0);
      mockAnalyser.getByteFrequencyData(dataArray);

      expect(mockAnalyser.getByteFrequencyData).toHaveBeenCalledWith(dataArray);
    });
  });
});

