/**
 * Webhook Configuration
 *
 * Centralized configuration for form submission webhook endpoints.
 * Update the endpoint values here to apply changes across all forms in the application.
 */

export const WEBHOOK_ENDPOINTS = {
  /**
   * Short form webhook - for quick contact/quote forms
   * Used on: index, services, process, areas pages
   */
  shortForm: "https://services.leadconnectorhq.com/hooks/Hdye2dupQT03NHLQbGTd/webhook-trigger/f9FDObzxp2RqbbmEbzdt",

  /**
   * Discount webhook - for special offers/discount requests
   * Used on: promotional pages
   */
  discount: "https://services.leadconnectorhq.com/hooks/Hdye2dupQT03NHLQbGTd/webhook-trigger/ZGITkbhB6WvyozjBSbVW",

  /**
   * Full contact form webhook - for detailed contact inquiries
   * Used on: contact page
   */
  fullContact: "https://services.leadconnectorhq.com/hooks/Hdye2dupQT03NHLQbGTd/webhook-trigger/[REPLACE_WITH_FULL_CONTACT_WEBHOOK]",

  /**
   * Negative feedback webhook - for feedback with ratings below 4 stars
   * Used on: feedback page
   */
  negativeFeedback: "https://services.leadconnectorhq.com/hooks/Hdye2dupQT03NHLQbGTd/webhook-trigger/[REPLACE_WITH_NEGATIVE_FEEDBACK_WEBHOOK]",
} as const;

/**
 * Helper function to get webhook endpoint by type
 */
export function getWebhookEndpoint(type: keyof typeof WEBHOOK_ENDPOINTS): string {
  return WEBHOOK_ENDPOINTS[type];
}
