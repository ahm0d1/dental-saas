/**
 * Lightweight API-level event emitter for cross-cutting notifications (e.g. 403 Forbidden)
 * Keeps HTTP layer decoupled from UI components.
 */

type ForbiddenHandler = (message: string) => void;
type RefreshHandler = () => void;

const forbiddenHandlers = new Set<ForbiddenHandler>();
const appointmentsRefreshHandlers = new Set<RefreshHandler>();

export const apiEvents = {
  /**
   * Subscribe to 403 Forbidden events
   * Returns an unsubscribe function
   */
  onForbidden(handler: ForbiddenHandler): () => void {
    forbiddenHandlers.add(handler);
    return () => {
      forbiddenHandlers.delete(handler);
    };
  },

  /**
   * Dispatch a 403 Forbidden event to all active listeners
   */
  triggerForbidden(message: string): void {
    forbiddenHandlers.forEach((handler) => {
      try {
        handler(message);
      } catch (err) {
        console.error("Error in forbidden event handler:", err);
      }
    });
  },

  onAppointmentsRefresh(handler: RefreshHandler): () => void {
    appointmentsRefreshHandlers.add(handler);
    return () => {
      appointmentsRefreshHandlers.delete(handler);
    };
  },

  triggerAppointmentsRefresh(): void {
    appointmentsRefreshHandlers.forEach((handler) => {
      try {
        handler();
      } catch (err) {
        console.error("Error in appointments refresh handler:", err);
      }
    });
  },
};
