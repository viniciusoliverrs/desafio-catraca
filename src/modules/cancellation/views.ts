import { escapeHtml } from '../../views/layout.js';
import type { EventWithAvailability } from '../events/service.js';

export function renderCancellationAction(
  event: EventWithAvailability,
): string {
  if (event.status !== 'published') {
    return '';
  }

  return `
    <form method="POST" action="/organizer/events/${escapeHtml(event.id)}/cancel" style="display:inline;">
      <button type="submit" class="btn btn-danger">Cancelar evento</button>
    </form>
  `;
}
