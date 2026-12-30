import { escapeHtml, formatCentsToBrl } from '../../views/layout.js';
import type { EventWithAvailability } from '../events/service.js';
import type { EventDashboardMetrics } from './dashboard.js';

export function renderEventDashboardSection(
  metrics: EventDashboardMetrics,
): string {
  return `
    <div class="card" id="event-dashboard">
      <h2>Painel do Evento</h2>
      <div class="metrics-grid">
        <div class="metric-box" data-metric="confirmed">
          <div class="metric-label">Confirmados</div>
          <div class="metric-value">${metrics.confirmed}</div>
        </div>
        <div class="metric-box" data-metric="pending">
          <div class="metric-label">Pendentes</div>
          <div class="metric-value">${metrics.pending}</div>
        </div>
        <div class="metric-box" data-metric="checkedIn">
          <div class="metric-label">Check-ins</div>
          <div class="metric-value">${metrics.checkedIn}</div>
        </div>
        <div class="metric-box" data-metric="availableSeats">
          <div class="metric-label">Vagas disponíveis</div>
          <div class="metric-value">${metrics.availableSeats}</div>
        </div>
        <div class="metric-box" data-metric="revenue">
          <div class="metric-label">Receita</div>
          <div class="metric-value">${escapeHtml(formatCentsToBrl(metrics.revenueCents))}</div>
        </div>
        <div class="metric-box" data-metric="refunded">
          <div class="metric-label">Estornados</div>
          <div class="metric-value">${metrics.refunded}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderCheckinSection(
  event: EventWithAvailability,
  opts?: { checkinMessage?: string; checkinOk?: boolean },
): string {
  const cancelledNotice =
    event.status === 'cancelled'
      ? '<div class="alert alert-info">Evento cancelado</div>'
      : '';

  const resultBanner = opts?.checkinMessage
    ? `<div class="alert ${opts.checkinOk ? 'alert-success' : 'alert-error'}" data-checkin-result="true">${escapeHtml(opts.checkinMessage)}</div>`
    : '';

  return `
    <div class="card" id="event-checkin">
      <h2>Check-in</h2>
      ${cancelledNotice}
      ${resultBanner}
      <form method="POST" action="/organizer/events/${escapeHtml(event.id)}/checkin">
        <div class="field">
          <label for="checkin-code">Código do ingresso</label>
          <input
            id="checkin-code"
            name="code"
            type="text"
            placeholder="Ex.: ABCD1234"
            autocomplete="off"
            required
          />
        </div>
        <button type="submit" class="btn">Validar check-in</button>
      </form>
    </div>
  `;
}
