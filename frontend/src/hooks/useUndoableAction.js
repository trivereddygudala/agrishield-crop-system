import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();

  const executeWithUndo = useCallback(({
    title,
    message,
    onOptimistic,
    onUndo,
    onCommit,
    duration = 5000,
    undoLabel,
    undoneTitle,
    undoneMessage,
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
        undoLabel: undoLabel || t('common.undo_5s', 'UNDO (5s)'),
        undoneTitle: undoneTitle || `↩️ ${t('common.action_undone', 'Action Undone')}`,
        undoneMessage: undoneMessage || t('common.changes_restored', 'Your changes were safely restored.'),
      });
    } else {
      // Fallback if toast context not mounted: commit immediately
      if (onCommit) onCommit();
    }
  }, [toast, t]);

  return { executeWithUndo };
}
