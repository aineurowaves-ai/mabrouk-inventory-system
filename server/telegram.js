/**
 * Telegram group notifications for new orders (French copy).
 * Requires TELEGRAM_ENABLED=true, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
 * Failures never break order creation — only logged.
 */

const MAX_LINES = 25;

const SHOP_ROLE_FR = {
  manager: 'Manager',
  warehouse: 'Entrepôt',
  'stock-control': 'Contrôle de stock',
  stockcontrol: 'Contrôle de stock',
  stock_control: 'Contrôle de stock',
};

const DEPT_FR = {
  kitchen: 'Cuisine',
  bar: 'Bar',
  hotel: 'Hôtel',
  office: 'Bureau',
  cafe: 'Café',
  spa: 'Spa',
};

function enabled() {
  return String(process.env.TELEGRAM_ENABLED ?? 'false').toLowerCase() === 'true';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatCasablancaNow() {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Casablanca',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

function formatLines(lines) {
  const rows = (lines || [])
    .map((l) => {
      const name = l.name || l.goodsName || 'Article';
      const qty = l.amount ?? l.qty ?? 1;
      const unit = l.unit ? ` ${l.unit}` : '';
      return `• ${escapeHtml(name)} × ${escapeHtml(qty)}${escapeHtml(unit)}`;
    })
    .filter(Boolean);
  if (!rows.length) return '• (aucune ligne)';
  if (rows.length <= MAX_LINES) return rows.join('\n');
  const shown = rows.slice(0, MAX_LINES);
  const rest = rows.length - MAX_LINES;
  return `${shown.join('\n')}\n… +${rest} de plus`;
}

function shopRoleLabel(role) {
  const key = String(role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
  return SHOP_ROLE_FR[key] || SHOP_ROLE_FR[key.replace(/_/g, '-')] || 'Utilisateur';
}

function deptLabel(department) {
  const key = String(department || '')
    .trim()
    .toLowerCase();
  return DEPT_FR[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : '—');
}

/**
 * Send a plain/HTML message to the configured group chat.
 * @returns {Promise<boolean>} true if sent
 */
export async function notifyOrder(text) {
  if (!enabled()) {
    console.warn('[telegram] skip: TELEGRAM_ENABLED is not true');
    return false;
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn('[telegram] skip: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID missing');
    return false;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.ok) {
      console.warn('[telegram] send failed:', body?.description || res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[telegram] send error:', err?.message || err);
    return false;
  }
}

/** External shop → Main Warehouse */
export async function notifyShopOrder({ role, lines }) {
  const when = formatCasablancaNow();
  const who = shopRoleLabel(role);
  const text = [
    '<b>🛒 Commande magasin</b> (livrer à l’entrepôt principal)',
    `Quand : ${escapeHtml(when)}`,
    `Commandé par : <b>${escapeHtml(who)}</b>`,
    '',
    formatLines(lines),
  ].join('\n');
  return notifyOrder(text);
}

/** Department → Main Warehouse (deliver back to that department) */
export async function notifyWhRequest({ department, lines }) {
  const when = formatCasablancaNow();
  const dept = deptLabel(department);
  const text = [
    `<b>📦 Commande de ${escapeHtml(dept)}</b> (livrer à ${escapeHtml(dept)})`,
    `Quand : ${escapeHtml(when)}`,
    `Utilisateur : <b>${escapeHtml(dept)}</b>`,
    '',
    formatLines(lines),
  ].join('\n');
  return notifyOrder(text);
}
