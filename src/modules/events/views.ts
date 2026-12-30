import {
  escapeHtml,
  formatCentsToBrl,
  formatDateTime,
  renderLayout,
} from '../../views/layout.js';
import type { AuthUser } from '../auth/service.js';
import { getStorefrontHooks } from './managementHooks.js';
import type { EventStatus } from './occupancy.js';
import type { EventWithAvailability } from './service.js';

export function formatEventStatusLabel(status: EventStatus): string {
  switch (status) {
    case 'draft':
      return 'Rascunho';
    case 'published':
      return 'Publicado';
    case 'cancelled':
      return 'Cancelado';
  }
}

export function formatDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function renderStorefrontPage(opts: {
  events: EventWithAvailability[];
  user?: AuthUser;
  flashError?: string;
  flashSuccess?: string;
}): string {
  const { events, user, flashError, flashSuccess } = opts;
  const hooks = getStorefrontHooks();

  const content =
    events.length === 0
      ? '<div class="card"><p>Nenhum evento disponível no momento.</p></div>'
      : events
          .map((ev) => {
            const actionHtml = hooks.renderEventAction
              ? hooks.renderEventAction(ev, user)
              : ev.availableSeats <= 0
                ? '<p class="sold-out">Ingressos esgotados</p>'
                : '';

            return `
              <div class="card" data-event-id="${escapeHtml(ev.id)}">
                <h2>${escapeHtml(ev.name)}</h2>
                <p><strong>Data e hora:</strong> ${escapeHtml(formatDateTime(ev.startsAt))}</p>
                <p><strong>Local:</strong> ${escapeHtml(ev.location)}</p>
                <p><strong>Preço:</strong> ${escapeHtml(formatCentsToBrl(ev.priceCents))}</p>
                <p><strong>Vagas disponíveis:</strong> ${ev.availableSeats}</p>
                ${actionHtml}
              </div>
            `;
          })
          .join('');

  return renderLayout({
    title: 'Vitrine de Eventos',
    user,
    flashError,
    flashSuccess,
    body: `<h1>Vitrine de Eventos</h1>${content}`,
  });
}

export function renderOrganizerEventsPage(opts: {
  events: EventWithAvailability[];
  user: AuthUser;
}): string {
  const rows =
    opts.events.length === 0
      ? '<p>Você ainda não criou nenhum evento.</p>'
      : `
        <table>
          <thead>
            <tr>
              <th>Evento</th>
              <th>Data</th>
              <th>Local</th>
              <th>Preço</th>
              <th>Lotação</th>
              <th>Vagas disponíveis</th>
              <th>Status</th>
              <th>Gestão</th>
            </tr>
          </thead>
          <tbody>
            ${opts.events
              .map(
                (ev) => `
              <tr>
                <td>${escapeHtml(ev.name)}</td>
                <td>${escapeHtml(formatDateTime(ev.startsAt))}</td>
                <td>${escapeHtml(ev.location)}</td>
                <td>${escapeHtml(formatCentsToBrl(ev.priceCents))}</td>
                <td>${ev.capacity}</td>
                <td>${ev.availableSeats}</td>
                <td><span class="badge badge-${ev.status}">${escapeHtml(formatEventStatusLabel(ev.status))}</span></td>
                <td><a href="/organizer/events/${escapeHtml(ev.id)}" class="btn">Gerenciar</a></td>
              </tr>
            `,
              )
              .join('')}
          </tbody>
        </table>
      `;

  return renderLayout({
    title: 'Meus Eventos',
    user: opts.user,
    body: `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
        <h1 style="margin:0;">Área do Organizador — Meus Eventos</h1>
        <a href="/organizer/events/new" class="btn">Novo evento</a>
      </div>
      <div class="card">${rows}</div>
    `,
  });
}

export function renderNewEventPage(opts: {
  user: AuthUser;
  values?: {
    name?: string;
    startsAt?: string;
    location?: string;
    capacity?: string;
    price?: string;
  };
  error?: string;
}): string {
  const v = opts.values ?? {};
  return renderLayout({
    title: 'Novo Evento',
    user: opts.user,
    flashError: opts.error,
    body: `
      <div class="card">
        <h1>Criar evento (rascunho)</h1>
        <form method="POST" action="/organizer/events">
          <div class="field">
            <label for="name">Nome do evento</label>
            <input id="name" name="name" type="text" required value="${escapeHtml(v.name ?? '')}" />
          </div>
          <div class="field">
            <label for="startsAt">Data e hora de início</label>
            <input id="startsAt" name="startsAt" type="datetime-local" required value="${escapeHtml(v.startsAt ?? '')}" />
          </div>
          <div class="field">
            <label for="location">Local</label>
            <input id="location" name="location" type="text" required value="${escapeHtml(v.location ?? '')}" />
          </div>
          <div class="field">
            <label for="capacity">Lotação</label>
            <input id="capacity" name="capacity" type="number" min="1" step="1" required value="${escapeHtml(v.capacity ?? '')}" />
          </div>
          <div class="field">
            <label for="price">Preço (R$)</label>
            <input id="price" name="price" type="text" placeholder="100,00" required value="${escapeHtml(v.price ?? '')}" />
          </div>
          <button type="submit" class="btn">Salvar rascunho</button>
          <a href="/organizer" class="btn btn-secondary">Voltar</a>
        </form>
      </div>
    `,
  });
}

export function renderEventManagementPage(opts: {
  user: AuthUser;
  event: EventWithAvailability;
  dashboardHtml?: string;
  checkinHtml?: string;
  cancellationHtml?: string;
  flashError?: string;
  flashSuccess?: string;
  formValues?: {
    name?: string;
    startsAt?: string;
    location?: string;
    capacity?: string;
    price?: string;
  };
}): string {
  const { event, user } = opts;
  const v = opts.formValues ?? {
    name: event.name,
    startsAt: formatDateTimeLocalValue(event.startsAt),
    location: event.location,
    capacity: String(event.capacity),
    price: formatCentsForInput(event.priceCents),
  };

  const publishSection =
    event.status === 'draft'
      ? `
        <form method="POST" action="/organizer/events/${escapeHtml(event.id)}/publish" style="display:inline;">
          <button type="submit" class="btn btn-success">Publicar evento</button>
        </form>
      `
      : '';

  const editSection =
    event.status === 'cancelled'
      ? `
        <div class="card">
          <h2>Edição bloqueada</h2>
          <p>Este evento foi cancelado de forma irreversível e não pode ser editado nem republicado.</p>
        </div>
      `
      : `
        <div class="card">
          <h2>Editar evento</h2>
          <form method="POST" action="/organizer/events/${escapeHtml(event.id)}/edit">
            <div class="field">
              <label for="name">Nome do evento</label>
              <input id="name" name="name" type="text" required value="${escapeHtml(v.name ?? '')}" />
            </div>
            <div class="field">
              <label for="startsAt">Data e hora de início</label>
              <input id="startsAt" name="startsAt" type="datetime-local" required value="${escapeHtml(v.startsAt ?? '')}" />
            </div>
            <div class="field">
              <label for="location">Local</label>
              <input id="location" name="location" type="text" required value="${escapeHtml(v.location ?? '')}" />
            </div>
            <div class="field">
              <label for="capacity">Lotação</label>
              <input id="capacity" name="capacity" type="number" min="1" step="1" required value="${escapeHtml(v.capacity ?? '')}" />
            </div>
            <div class="field">
              <label for="price">Preço (R$)</label>
              <input id="price" name="price" type="text" required value="${escapeHtml(v.price ?? '')}" />
            </div>
            <button type="submit" class="btn">Salvar alterações</button>
          </form>
        </div>
      `;

  return renderLayout({
    title: `Gestão — ${event.name}`,
    user,
    flashError: opts.flashError,
    flashSuccess: opts.flashSuccess,
    body: `
      <p><a href="/organizer">&larr; Voltar para Meus Eventos</a></p>
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <h1 style="margin:0 0 6px 0;">${escapeHtml(event.name)}</h1>
            <span class="badge badge-${event.status}">${escapeHtml(formatEventStatusLabel(event.status))}</span>
            <span style="margin-left:8px; color:#6b7280;">ID: <code>${escapeHtml(event.id)}</code></span>
          </div>
          <div>
            ${publishSection}
            ${opts.cancellationHtml ?? ''}
          </div>
        </div>
        <p><strong>Data e hora:</strong> ${escapeHtml(formatDateTime(event.startsAt))}</p>
        <p><strong>Local:</strong> ${escapeHtml(event.location)}</p>
        <p><strong>Preço atual:</strong> ${escapeHtml(formatCentsToBrl(event.priceCents))}</p>
        <p><strong>Lotação:</strong> ${event.capacity} | <strong>Vagas disponíveis:</strong> ${event.availableSeats}</p>
      </div>
      ${opts.dashboardHtml ?? ''}
      ${opts.checkinHtml ?? ''}
      ${editSection}
    `,
  });
}

export function renderForbiddenEventPage(user: AuthUser): string {
  return renderLayout({
    title: 'Acesso negado',
    user,
    body: '<h1>Acesso negado</h1><p>Você não tem permissão para acessar este evento.</p>',
  });
}
