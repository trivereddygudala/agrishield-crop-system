import { useCallback } from 'react';
import { useToast } from '../components/ui/toast';

/**
 * useUndoableAction hook
 * Enables optimistic execution with an animated 5-second Undo snackbar.
 * 
 * Example usage:
 * const { executeWithUndo } = useUndoableAction();
 * 
 * executeWithUndo({
 *   title: 'Equipment Booking Cancelled',
 *   message: 'Order #BK-1042 was cancelled.',
 *   onOptimistic: () => setBookings(prev => prev.filter(b => b.id !== id)),
 *   onUndo: () => setBookings(prev => [cancelledBooking, ...prev]),
 *   onCommit: async () => await API.delete(`/api/equipment/bookings/${id}`),
 *   duration: 5000
 * });
 */
export function useUndoableAction() {
  const toast = useToast();

  const executeWithUndo = useCallback(({
    title,
    message,
    onOptimistic,
    onUndo,
    onCommit,
    duration = 5000,
  }) => {
    // 1. Immediately run optimistic update
    if (onOptimistic) {
      try {
        onOptimistic();
      } catch (err) {
        console.error('[useUndoableAction] Optimistic update failed:', err);
      }
    }

    // 2. Spawn 5-second Undo Snackbar
    if (toast && toast.undoable) {
      toast.undoable(title, message, {
        onUndo,
        onCommit,
        duration,
      });
    } else {
      // Fallback if toast context not mounted: commit immediately
      if (onCommit) onCommit();
    }
  }, [toast]);

  return { executeWithUndo };
}
