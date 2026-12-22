/**
 * useFirstScore calculation utility
 * Determines priority score for inventory items
 */

export interface UseFirstScoreParams {
  daysToExpiry: number | null; // null if no expiry date
  isOpen: boolean;
}

/**
 * Calculate useFirstScore for an inventory item
 * 
 * Formula:
 * - baseScore = max(0, 30 - daysToExpiry)
 * - if open: +10
 * 
 * Higher score = use first
 */
export const calculateUseFirstScore = ({
  daysToExpiry,
  isOpen,
}: UseFirstScoreParams): number => {
  // If no expiry date, base score is 0
  if (daysToExpiry === null) {
    return isOpen ? 10 : 0;
  }

  // Base score decreases as days to expiry increase
  // Max score when expiring today (30), decreases to 0 at 30+ days
  const baseScore = Math.max(0, 30 - daysToExpiry);

  // Add bonus if item is open
  const openBonus = isOpen ? 10 : 0;

  return baseScore + openBonus;
};

/**
 * Get expiration status color based on days to expiry
 */
export const getExpirationStatus = (
  daysToExpiry: number | null
): 'fresh' | 'warning' | 'critical' => {
  if (daysToExpiry === null) {
    return 'fresh';
  }

  if (daysToExpiry < 0) {
    return 'critical'; // Expired
  }

  if (daysToExpiry <= 3) {
    return 'warning'; // Expiring soon
  }

  return 'fresh'; // Good
};

/**
 * Format expiration text for display
 */
export const formatExpirationText = (
  daysToExpiry: number | null
): string => {
  if (daysToExpiry === null) {
    return 'No date';
  }

  if (daysToExpiry < 0) {
    const daysAgo = Math.abs(daysToExpiry);
    return `Expired ${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`;
  }

  if (daysToExpiry === 0) {
    return 'Expires today';
  }

  if (daysToExpiry === 1) {
    return 'Expires tomorrow';
  }

  return `Expires in ${daysToExpiry} days`;
};

