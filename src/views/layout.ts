import type { AuthUser } from '../modules/auth/service.js';

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatCentsToBrl(cents: number): string {
  const reais = (cents / 100).toFixed(2).replace('.', ',');
  return `R$ ${reais}`;
}

export function formatDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function renderLayout(options: {
  title: string;
  user?: AuthUser;
  body: string;
  flashError?: string;
  flashSuccess?: string;
}): string {
  const { title, user, body, flashError, flashSuccess } = options;

  const navLinks: string[] = ['<a href="/">Vitrine</a>'];
  if (!user) {
    navLinks.push('<a href="/login">Entrar</a>');
    navLinks.push('<a href="/register">Criar conta</a>');
  } else if (user.role === 'participant') {
    navLinks.push('<a href="/my-tickets">Meus ingressos</a>');
    navLinks.push(
      `<span class="user-badge">${escapeHtml(user.name)}</span>`,
    );
    navLinks.push(
      '<form method="POST" action="/logout" class="inline-form"><button type="submit" class="btn-link">Sair</button></form>',
    );
  } else if (user.role === 'organizer') {
    navLinks.push('<a href="/organizer">Área do Organizador</a>');
    navLinks.push(
      `<span class="user-badge">${escapeHtml(user.name)} (Organizador)</span>`,
    );
    navLinks.push(
      '<form method="POST" action="/logout" class="inline-form"><button type="submit" class="btn-link">Sair</button></form>',
    );
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — Catraca</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      background: #f5f6f8;
      color: #1a1f2b;
      line-height: 1.5;
    }
    header {
      background: #111827;
      color: #fff;
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    header a { color: #fff; text-decoration: none; font-weight: 500; }
    header .brand { font-size: 1.2rem; font-weight: 700; }
    header nav { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .user-badge { color: #9ca3af; font-size: 0.9rem; }
    .inline-form { display: inline; margin: 0; }
    .btn-link {
      background: transparent;
      border: 1px solid #4b5563;
      color: #fff;
      padding: 4px 10px;
      border-radius: 4px;
      cursor: pointer;
    }
    main { max-width: 960px; margin: 24px auto; padding: 0 16px 48px; }
    .card {
      background: #fff;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 16px;
    }
    .alert { padding: 12px 16px; border-radius: 6px; margin-bottom: 16px; font-weight: 500; }
    .alert-error { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .alert-success { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .alert-info { background: #e0f2fe; color: #075985; border: 1px solid #7dd3fc; }
    .field { margin-bottom: 12px; }
    .field label { display: block; font-weight: 600; margin-bottom: 4px; }
    .field input, .field select {
      width: 100%;
      max-width: 420px;
      padding: 8px 10px;
      border: 1px solid #d1d5db;
      border-radius: 6px;
      font-size: 0.95rem;
    }
    .btn {
      display: inline-block;
      background: #2563eb;
      color: #fff;
      border: none;
      padding: 8px 16px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.95rem;
      text-decoration: none;
      font-weight: 500;
    }
    .btn-danger { background: #dc2626; }
    .btn-secondary { background: #4b5563; }
    .btn-success { background: #16a34a; }
    table { width: 100%; border-collapse: collapse; background: #fff; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e5e7eb; }
    th { background: #f9fafb; font-weight: 600; }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }
    .metric-box {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 12px;
    }
    .metric-label { font-size: 0.85rem; color: #4b5563; }
    .metric-value { font-size: 1.35rem; font-weight: 700; margin-top: 4px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      background: #e5e7eb;
      color: #1f2937;
    }
    .badge-published, .badge-confirmed { background: #dcfce7; color: #166534; }
    .badge-pending, .badge-draft { background: #fef3c7; color: #92400e; }
    .badge-cancelled, .badge-declined, .badge-refunded { background: #fee2e2; color: #991b1b; }
    .sold-out { color: #991b1b; font-weight: 700; }
    .code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; }
  </style>
</head>
<body>
  <header>
    <a href="/" class="brand">Catraca</a>
    <nav>${navLinks.join('')}</nav>
  </header>
  <main>
    ${flashError ? `<div class="alert alert-error">${escapeHtml(flashError)}</div>` : ''}
    ${flashSuccess ? `<div class="alert alert-success">${escapeHtml(flashSuccess)}</div>` : ''}
    ${body}
  </main>
</body>
</html>`;
}
