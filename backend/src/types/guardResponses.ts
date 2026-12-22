/**
 * Unified Response Types for Guards
 * Ensures consistent JSON shapes across chat and voice endpoints
 */

/**
 * Standard success response
 */
export interface SuccessResponse {
  success: true;
  [key: string]: any;
}

/**
 * Response when message is redirected (off-topic)
 */
export interface RedirectedResponse {
  success: true;
  redirected: true;
  message: string;
  meta?: {
    original?: string;
    reason: 'off_topic';
  };
}

/**
 * Response when content is moderated (harmful)
 */
export interface ModeratedResponse {
  success: true;
  moderated: true;
  message: string;
  meta?: {
    reason: 'content_policy';
  };
}

/**
 * Response when rate limited
 */
export interface RateLimitResponse {
  success: false;
  message: string;
  code: 'RATE_LIMIT_MINUTE' | 'RATE_LIMIT_HOUR' | 'RATE_LIMIT_DAY';
  retryAfter: number;
}

/**
 * Error response
 */
export interface ErrorResponse {
  success: false;
  message: string;
  code?: string;
  error?: string;
}

/**
 * Union type for all possible guard responses
 */
export type GuardResponse = 
  | SuccessResponse 
  | RedirectedResponse 
  | ModeratedResponse 
  | RateLimitResponse 
  | ErrorResponse;

/**
 * Type guard to check if response is redirected
 */
export function isRedirectedResponse(response: any): response is RedirectedResponse {
  return response?.success === true && response?.redirected === true;
}

/**
 * Type guard to check if response is moderated
 */
export function isModeratedResponse(response: any): response is ModeratedResponse {
  return response?.success === true && response?.moderated === true;
}

/**
 * Type guard to check if response is rate limited
 */
export function isRateLimitResponse(response: any): response is RateLimitResponse {
  return response?.success === false && response?.code?.startsWith('RATE_LIMIT');
}

/**
 * Type guard to check if response is error
 */
export function isErrorResponse(response: any): response is ErrorResponse {
  return response?.success === false;
}

