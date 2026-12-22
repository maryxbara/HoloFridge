/**
 * Mock redis module for tests
 * Redis is an optional dependency that may not be installed
 */

import { jest } from '@jest/globals';

export const createClient = jest.fn(() => ({
  connect: jest.fn(),
  disconnect: jest.fn(),
  get: jest.fn(),
  set: jest.fn(),
  on: jest.fn(),
  quit: jest.fn(),
}));

export default {
  createClient,
};

