/**
 * IT-Старт — Официальный автономный ВКонтакте-бот
 *
 * Серверный процесс Node.js для Render.com / локального запуска:
 * - Работает через Bots Long Poll API ВКонтакте (api.vk.com)
 * - Подключен к общей базе данных Supabase (public.internships)
 * - Единый каталог вакансий работодателей (Т-Банк, Контур, Directum, Т1, Яндекс, Ozon, Сбер, Авито, VK)
 * - Команды бота: Начать (/start), Стажировки (/vacancies), Компании (/companies), Роадмапы (/roadmaps), Вопросы (/questions), Подписка (/subscribe), Статус (/status), Помощь (/help)
 * - Интерактивные клавиатуры (Inline Keyboard & Keyboard buttons)
 * - Рассылка уведомлений о новых вакансиях подписчикам в VK
 * - Безопасный fallback-режим: при отсутствии VK_BOT_TOKEN работает в демо-режиме без падений
 *
 * Запуск:
 *   npm run bot:vk
 * или:
 *   VK_BOT_TOKEN="ВАШ_ТОКЕН_ГРУППЫ" node bot/vk_bot.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMPANIES_DATA,
  findCompanyByQuery,
  ALL_INTERNSHIPS,
  SEED_INTERNSHIPS,
  PORTAL_FALLBACK_VACANCIES,
  getActiveInternships,
  LAST_SCAN_STATUS,
  ALL_TARGET_TG_CHANNELS,
  CAREER_WEBSITES_DATA,
  scanChannelsAndSyncSupabase,
  supabase,
  DIRECTION_ALIASES,
  DIRECTION_TITLES,
  DIRECTION_SUBTRACK_MAP,
  ALL_DIRECTION_IDS,
  SHORT_DIRECTION_LABELS,
  resolveDirectionByQuery,
  formatSalary,
  resolveChannelHandle,
  getCompanySegmentBot,
  getVacancySourceCategoryBot,
  normalizeVacancyTitle,
  getUserUpcomingDeadlines,
} from './bot.mjs';

export {
  ALL_INTERNSHIPS,
  SEED_INTERNSHIPS,
  PORTAL_FALLBACK_VACANCIES,
  DIRECTION_ALIASES,
  DIRECTION_TITLES,
  DIRECTION_SUBTRACK_MAP,
  ALL_DIRECTION_IDS,
  SHORT_DIRECTION_LABELS,
  resolveDirectionByQuery,
  formatSalary,
  resolveChannelHandle,
  getCompanySegmentBot,
  getVacancySourceCategoryBot,
};

// Auto-load .env configuration if present
function autoLoadEnv() {
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidateEnvPaths = [
      path.resolve(currentDir, '.env'),
      path.resolve(currentDir, '..', '.env'),
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), 'bot', '.env'),
    ];

    for (const envPath of candidateEnvPaths) {
      if (fs.existsSync(envPath)) {
        if (typeof process.loadEnvFile === 'function') {
          try {
            process.loadEnvFile(envPath);
          } catch {
            parseEnvFile(envPath);
          }
        } else {
          parseEnvFile(envPath);
        }
      }
    }
  } catch {}
}

function parseEnvFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0) {
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  } catch {}
}

if (process.env.NODE_ENV !== 'test') {
  autoLoadEnv();
}

// Configuration
const isDirectCli =
  typeof process !== 'undefined' &&
  Boolean(process.argv?.[1]) &&
  (process.argv[1].endsWith('vk_bot.mjs') || process.argv[1].endsWith('vk_bot.js'));

export const VK_BOT_TOKEN =
  process.env.VK_BOT_TOKEN ||
  process.env.VK_GROUP_TOKEN ||
  (process.argv?.[2] && process.argv[2].startsWith('vk1.a.')
    ? process.argv[2]
    : isDirectCli && process.argv?.[2] && !process.argv[2].startsWith('-')
    ? process.argv[2]
    : '');

export const VK_GROUP_ID = process.env.VK_GROUP_ID || '242573933';
export const VK_APP_ID = process.env.VK_APP_ID || '54857681';
export const VK_API_VERSION = '5.199';
export const VK_API_BASE = 'https://api.vk.com/method';
export const GITHUB_PAGES_URL = 'https://oioiqp.github.io/it-start/';
export const BACKEND_URL =
  process.env.RENDER_EXTERNAL_URL ||
  process.env.RENDER_URL ||
  process.env.BACKEND_URL ||
  process.env.PUBLIC_URL ||
  process.env.KOYEB_PUBLIC_URL ||
  (process.env.KOYEB_PUBLIC_DOMAIN ? `https://${process.env.KOYEB_PUBLIC_DOMAIN.replace(/\/+$/, '')}/` : '') ||
  'https://it-start-bot.onrender.com/';
export const RENDER_URL = BACKEND_URL;
export const PUBLIC_WEB_URL =
  process.env.WEBAPP_URL ||
  process.env.PUBLIC_URL ||
  process.env.KOYEB_PUBLIC_URL ||
  (process.env.KOYEB_PUBLIC_DOMAIN ? `https://${process.env.KOYEB_PUBLIC_DOMAIN.replace(/\/+$/, '')}/` : '') ||
  GITHUB_PAGES_URL;
export const VK_COMMUNITY_URL = process.env.VK_COMMUNITY_URL || 'https://vk.com/club242573933';

export const VK_BOT_CONFIG = {
  version: VK_API_VERSION,
  apiBase: VK_API_BASE,
  defaultUrl: GITHUB_PAGES_URL,
  communityUrl: VK_COMMUNITY_URL,
  appId: VK_APP_ID,
  botName: 'IT-Старт VK Бот',
};

// In-memory subscribers store & notification prefs for VK push notifications
export const vkSubscribers = new Map();
export const vkUserPrefsStore = new Map();
export const mutedVkSubscribers = new Set();

// In-memory user menu tracking for contextual numbered commands (main, vacancies, companies)
export const userMenuState = new Map();

export function clearUserMenuState() {
  userMenuState.clear();
}

/**
 * Send a new VK message or edit an existing one on inline callback
 */
async function sendVkOrEdit(peerId, message, keyboard, token, conversationMessageId = null) {
  const basePayload = {
    peer_id: peerId,
    message,
    ...(keyboard ? { keyboard } : {}),
  };

  if (token && conversationMessageId) {
    const editRes = await callVk(
      'messages.edit',
      {
        ...basePayload,
        cmid: conversationMessageId,
      },
      token
    );
    if (editRes.ok) {
      return {
        edited: true,
        reply: {
          ...basePayload,
          random_id: Math.floor(Math.random() * 2147483647),
        },
      };
    }
  }

  const sendPayload = {
    ...basePayload,
    random_id: Math.floor(Math.random() * 2147483647),
  };
  if (token) {
    await callVk('messages.send', sendPayload, token);
  }
  return { edited: false, reply: sendPayload };
}

// Helper: strip HTML tags & entities for VK messages
export function cleanHtmlForVk(html = '') {
  return String(html)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<b>(.*?)<\/b>/gi, '$1')
    .replace(/<strong>(.*?)<\/strong>/gi, '$1')
    .replace(/<i>(.*?)<\/i>/gi, '$1')
    .replace(/<em>(.*?)<\/em>/gi, '$1')
    .replace(/<code>(.*?)<\/code>/gi, '$1')
    .replace(/<pre>(.*?)<\/pre>/gis, '$1')
    .replace(/<a\s+(?:[^>]*?\s+)?href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .trim();
}

/**
 * Build a valid VK Keyboard JSON string
 * @param {Object} options
 * @param {Array<Array<Object>>} options.buttons - 2D array of button definitions
 * @param {boolean} [options.inline=true] - Inline keyboard vs Persistent chat keyboard
 * @param {boolean} [options.oneTime=false] - Hide standard keyboard after tap
 */
export function createVkKeyboard(options = {}) {
  const { buttons = [], inline = true, oneTime = false } = options;

  const formattedRows = buttons.map((row) =>
    row.map((btn) => {
      // 1. Link button
      if (btn.link) {
        return {
          action: {
            type: 'open_link',
            link: btn.link,
            label: String(btn.label).slice(0, 40),
          },
        };
      }

      // 2. VK Mini App button
      if (btn.app_id) {
        const appAction = {
          type: 'open_app',
          app_id: Number(btn.app_id),
          label: String(btn.label).slice(0, 40),
          hash: btn.hash || '',
        };
        if (btn.owner_id) {
          appAction.owner_id = Number(btn.owner_id);
        }
        return {
          action: appAction,
        };
      }

      // 3. Callback button
      if (btn.type === 'callback') {
        const payloadString =
          typeof btn.payload === 'object' ? JSON.stringify(btn.payload) : String(btn.payload || '{}');
        return {
          action: {
            type: 'callback',
            label: String(btn.label).slice(0, 40),
            payload: payloadString,
          },
          color: btn.color || 'secondary',
        };
      }

      // 4. Regular text button
      const payloadString =
        typeof btn.payload === 'object' ? JSON.stringify(btn.payload) : String(btn.payload || '{}');

      return {
        action: {
          type: 'text',
          label: String(btn.label).slice(0, 40),
          payload: payloadString,
        },
        color: btn.color || 'secondary', // 'primary' | 'secondary' | 'positive' | 'negative'
      };
    })
  );

  return JSON.stringify({
    one_time: inline ? false : Boolean(oneTime),
    inline: Boolean(inline),
    buttons: formattedRows,
  });
}

export function formatLocation(item) {
  if (!item) return 'Удаленно';
  const format = (item.format || '').trim();
  let rawLoc = (item.location || item.city || '').trim();
  if (!rawLoc) return format || 'Удаленно';
  if (!format) return rawLoc;
  if (rawLoc.toLowerCase() === format.toLowerCase()) return format;

  rawLoc = rawLoc.replace(/Санкт-Петербург/gi, 'СПб');

  if (rawLoc.includes('/')) {
    const parts = rawLoc.split('/').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 2) {
      return format === 'Удаленно' ? `${format} (РФ)` : `${format} (${parts[0]}+)`;
    }
    if (parts.length === 2) {
      return format === 'Удаленно' ? `${format} (РФ)` : `${format} (${parts.join(', ')})`;
    }
  }
  if (rawLoc.toLowerCase().includes(format.toLowerCase())) {
    return rawLoc;
  }
  return `${format} (${rawLoc})`;
}

// Predefined Keyboards (each <= 10 buttons for VK API limits)
export const MAIN_VK_INLINE_KEYBOARD = createVkKeyboard({
  inline: true,
  buttons: [
    [
      { label: 'Открыть IT-Старт', app_id: VK_APP_ID },
    ],
    [
      { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
      { label: 'Компании', payload: { cmd: 'companies' }, color: 'primary' },
    ],
    [
      { label: 'Уведомления', payload: { cmd: 'notifications' }, color: 'positive' },
      { label: 'Сайт', link: PUBLIC_WEB_URL },
    ],
  ],
});

export const MAIN_VK_KEYBOARD = createVkKeyboard({
  inline: false,
  oneTime: false,
  buttons: [
    [
      { label: 'Открыть IT-Старт', app_id: VK_APP_ID },
    ],
    [
      { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
      { label: 'Компании', payload: { cmd: 'companies' }, color: 'secondary' },
    ],
    [
      { label: 'Дедлайны', payload: { cmd: 'deadlines' }, color: 'secondary' },
      { label: 'Уведомления', payload: { cmd: 'notifications' }, color: 'secondary' },
      { label: 'Помощь', payload: { cmd: 'help' }, color: 'secondary' },
    ],
  ],
});

export const VACANCIES_VK_KEYBOARD = createVkKeyboard({
  inline: true,
  buttons: [
    [
      { label: 'Открыть в Mini App', app_id: VK_APP_ID },
    ],
    [
      { label: 'Финтех', payload: { cmd: 'vacancies', filter: 'fintech' }, color: 'primary' },
      { label: 'IT-компании', payload: { cmd: 'vacancies', filter: 'it' }, color: 'primary' },
      { label: 'Telegram', payload: { cmd: 'vacancies', source: 'telegram' }, color: 'positive' },
    ],
    [
      { label: 'Frontend', payload: { cmd: 'direction', id: 'frontend' }, color: 'secondary' },
      { label: 'Backend', payload: { cmd: 'direction', id: 'backend' }, color: 'secondary' },
      { label: 'Mobile', payload: { cmd: 'direction', id: 'mobile' }, color: 'secondary' },
    ],
    [
      { label: 'DS / ML', payload: { cmd: 'direction', id: 'data_science' }, color: 'secondary' },
      { label: 'QA', payload: { cmd: 'direction', id: 'qa' }, color: 'secondary' },
      { label: 'DevOps', payload: { cmd: 'direction', id: 'devops' }, color: 'secondary' },
    ],
  ],
});

export function buildVkVacanciesKeyboard(filter = 'all', sourceFilter = 'all', page = 0, totalPages = 1) {
  const f = String(filter || 'all').toLowerCase();
  const s = String(sourceFilter || 'all').toLowerCase();
  const rows = [];

  if (totalPages > 1) {
    const navRow = [];
    if (page > 0) {
      navRow.push({
        type: 'callback',
        label: '←',
        payload: { cmd: 'vacancies', filter: f, source: s, page: page - 1 },
        color: 'secondary',
      });
    }
    if (page < totalPages - 1) {
      navRow.push({
        type: 'callback',
        label: '→',
        payload: { cmd: 'vacancies', filter: f, source: s, page: page + 1 },
        color: 'secondary',
      });
    }
    if (navRow.length > 0) rows.push(navRow);
  }

  rows.push([
    { type: 'callback', label: 'Фильтры', payload: { cmd: 'vacfilters', filter: f, source: s }, color: 'primary' },
    { type: 'callback', label: 'Компании', payload: { cmd: 'companies' }, color: 'secondary' },
    { type: 'callback', label: 'Уведомления', payload: { cmd: 'notifications' }, color: 'secondary' },
  ]);

  if (f !== 'all' || s !== 'all') {
    rows.push([
      { type: 'callback', label: 'Сбросить фильтры', payload: { cmd: 'vacancies', filter: 'all', source: 'all', page: 0 }, color: 'secondary' },
    ]);
  } else {
    rows.push([{ label: 'Открыть в Mini App', app_id: VK_APP_ID }]);
  }

  return createVkKeyboard({ inline: true, buttons: rows });
}

export function buildVkFiltersKeyboard(filter = 'all', sourceFilter = 'all') {
  const f = String(filter || 'all').toLowerCase();
  const s = String(sourceFilter || 'all').toLowerCase();
  const dirBtn = (label, id) => ({
    type: 'callback',
    label: f === id ? `✓ ${label}` : label,
    payload: { cmd: 'vacancies', filter: id, source: s, page: 0 },
    color: f === id ? 'primary' : 'secondary',
  });
  return createVkKeyboard({
    inline: true,
    buttons: [
      [dirBtn('Frontend', 'frontend'), dirBtn('Backend', 'backend'), dirBtn('Mobile', 'mobile')],
      [dirBtn('DS / ML', 'data_science'), dirBtn('QA', 'qa'), dirBtn('DevOps', 'devops')],
      [
        { type: 'callback', label: f === 'fintech' ? '✓ Финтех' : 'Финтех', payload: { cmd: 'vacancies', filter: 'fintech', source: s, page: 0 }, color: f === 'fintech' ? 'primary' : 'secondary' },
        { type: 'callback', label: s === 'telegram' ? '✓ Telegram' : 'Telegram', payload: { cmd: 'vacancies', filter: f, source: s === 'telegram' ? 'all' : 'telegram', page: 0 }, color: s === 'telegram' ? 'positive' : 'secondary' },
        { type: 'callback', label: '← Назад', payload: { cmd: 'vacancies', filter: f, source: s, page: 0 }, color: 'primary' },
      ],
    ],
  });
}

export function buildVkNotificationKeyboard(prefs = {}) {
  const selected = new Set(Array.isArray(prefs.directions) ? prefs.directions : []);
  const isActive = Boolean(prefs.is_active);
  const dirBtn = (id) => ({
    type: 'callback',
    label: `${selected.has(id) ? '✓' : '·'} ${SHORT_DIRECTION_LABELS[id] || id}`,
    payload: { cmd: 'notify_dir', id },
    color: selected.has(id) ? 'positive' : 'secondary',
  });

  return createVkKeyboard({
    inline: true,
    buttons: [
      [
        {
          type: 'callback',
          label: isActive ? 'Отписаться от уведомлений' : 'Подписаться на уведомления',
          payload: { cmd: 'notify_toggle' },
          color: isActive ? 'negative' : 'positive',
        },
      ],
      [dirBtn('frontend'), dirBtn('backend'), dirBtn('mobile')],
      [dirBtn('data_science'), dirBtn('qa'), dirBtn('devops')],
      [
        { type: 'callback', label: 'Все', payload: { cmd: 'notify_all' }, color: 'primary' },
        { type: 'callback', label: 'Сброс', payload: { cmd: 'notify_clear' }, color: 'secondary' },
        { type: 'callback', label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
      ],
    ],
  });
}

// Grouped compact companies grid (10 buttons max)
export const COMPANIES_VK_KEYBOARD = createVkKeyboard({
  inline: true,
  buttons: [
    [
      { label: 'Т-Банк', payload: { cmd: 'company', id: 'tbank' }, color: 'positive' },
      { label: 'Сбер', payload: { cmd: 'company', id: 'sber' }, color: 'positive' },
      { label: 'Яндекс', payload: { cmd: 'company', id: 'yandex' }, color: 'primary' },
    ],
    [
      { label: 'Т1', payload: { cmd: 'company', id: 't1' }, color: 'primary' },
      { label: 'Контур', payload: { cmd: 'company', id: 'kontur' }, color: 'primary' },
      { label: 'Ozon', payload: { cmd: 'company', id: 'ozon' }, color: 'primary' },
    ],
    [
      { label: 'Directum', payload: { cmd: 'company', id: 'directum' }, color: 'secondary' },
      { label: 'Авито', payload: { cmd: 'company', id: 'avito' }, color: 'secondary' },
      { label: 'VK', payload: { cmd: 'company', id: 'vk' }, color: 'secondary' },
    ],
    [
      { label: 'Открыть в Mini App', app_id: VK_APP_ID },
    ],
  ],
});

export function formatVkVacancyMessage(item) {
  if (!item) return '';
  const cleanTitle = normalizeVacancyTitle(item.title || '', item.description || '', item.company);
  const url = item.applyUrl || item.url || GITHUB_PAGES_URL;
  return (
    `${item.company} — ${cleanTitle}\n` +
    `${formatSalary(item.salary)} · ${formatLocation(item)}\n` +
    `Отклик: ${url}`
  );
}

/**
 * Format a paginated list of vacancies for VK chat (minimalist)
 */
export function formatVkVacanciesList(items = [], title = 'Актуальные стажировки', limit = 4, page = 0) {
  const totalPages = Math.max(1, Math.ceil(items.length / limit));
  const safePage = Math.max(0, Math.min(Number(page) || 0, totalPages - 1));
  const slice = items.slice(safePage * limit, (safePage + 1) * limit);

  if (slice.length === 0) {
    return (
      `${title} (0)\n\n` +
      `По выбранному фильтру пока ничего не найдено. Попробуйте изменить фильтры или открыть Mini App.`
    );
  }

  let text = `${title} · ${items.length}\n`;
  text += `Стр. ${safePage + 1} из ${totalPages}\n\n`;

  slice.forEach((item, idx) => {
    const globalNum = safePage * limit + idx + 1;
    const verifiedApplyUrl = item.applyUrl || item.url || PUBLIC_WEB_URL;
    const loc = formatLocation(item);
    const srcCat = getVacancySourceCategoryBot(item);
    const tgPostUrl =
      item.sourcePostUrl && item.sourcePostUrl.includes('t.me/')
        ? item.sourcePostUrl
        : verifiedApplyUrl.includes('t.me/')
        ? verifiedApplyUrl
        : '';
    const deadlinePart =
      item.recruitmentType === 'scheduled' && item.applicationDeadline
        ? ` · ${item.applicationDeadline}`
        : '';
    const cleanTitle = normalizeVacancyTitle(item.title || '', item.description || '', item.company);

    text += `${globalNum}. ${item.company} — ${cleanTitle}\n`;
    text += `${formatSalary(item.salary)} · ${loc}${deadlinePart}\n`;
    if (srcCat === 'telegram' && tgPostUrl) {
      text += `К посту в TG → ${tgPostUrl}\n\n`;
    } else {
      text += `Вакансия → ${verifiedApplyUrl}\n\n`;
    }
  });

  text += `Mini App: https://vk.com/app${VK_APP_ID}`;
  return text;
}

/**
 * Convert VK keyboard object/string into clean text menu lines for environments
 * where keyboards are temporarily disabled or restricted (VK error 912 fallback)
 */
export function keyboardToTextMenu(keyboard) {
  if (!keyboard) return '';
  try {
    const kb = typeof keyboard === 'string' ? JSON.parse(keyboard) : keyboard;
    const buttons = kb.buttons || [];
    const flat = buttons.flat();
    const lines = [];
    flat.forEach((btn, idx) => {
      const action = btn.action || btn;
      const label = action.label || '';
      const link = action.link || '';
      const appId = action.app_id || '';
      if (appId) {
        lines.push(`[${idx + 1}] ${label}: https://vk.com/app${appId}`);
      } else if (link) {
        lines.push(`[${idx + 1}] ${label}: ${link}`);
      } else if (label) {
        lines.push(`[${idx + 1}] ${label}`);
      }
    });
    if (lines.length === 0) return '';
    return '\n\n📌 Меню команд (отправьте цифру или слово):\n' + lines.join('\n') + '\n[0] 🏠 Главное меню';
  } catch {
    return '';
  }
}

/**
 * Normalize and extract numeric VK Peer / User ID
 * Supports: 482655491, vk_482655491, id482655491, https://vk.com/id482655491, vk.com/id482655491
 */
export function cleanVkPeerId(raw) {
  if (raw === undefined || raw === null) return '';
  const str = String(raw).trim();
  let cleaned = str.replace(/^vk_/i, '').trim();
  const urlMatch = cleaned.match(/(?:(?:https?:\/\/)?(?:m\.)?vk\.com\/(?:id)?)?(\d+)/i);
  if (urlMatch && urlMatch[1] && /^\d+$/.test(urlMatch[1])) {
    return Number(urlMatch[1]);
  }
  if (/^id\d+$/i.test(cleaned)) {
    return Number(cleaned.replace(/^id/i, ''));
  }
  const digits = cleaned.replace(/[^0-9-]/g, '');
  if (/^-?\d+$/.test(digits) && digits.length >= 4) {
    return Number(digits);
  }
  return /^-?\d+$/.test(cleaned) ? Number(cleaned) : cleaned;
}

/**
 * Send request to VK API
 */
export async function callVk(method, params = {}, token = VK_BOT_TOKEN) {
  const tokenToUse =
    token ||
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  const cleanParams = { ...params };
  if (cleanParams.peer_id !== undefined && cleanParams.peer_id !== null) {
    cleanParams.peer_id = cleanVkPeerId(cleanParams.peer_id);
  }
  if (cleanParams.user_id !== undefined && cleanParams.user_id !== null) {
    cleanParams.user_id = cleanVkPeerId(cleanParams.user_id);
  }
  if (method === 'messages.send' && !cleanParams.random_id) {
    cleanParams.random_id = Math.floor(Math.random() * 2147483647);
  }

  if (!tokenToUse) {
    // Graceful fallback/mock mode when no token is configured
    return {
      ok: true,
      result: {
        mock: true,
        method,
        params: cleanParams,
        timestamp: new Date().toISOString(),
      },
    };
  }

  try {
    const url = `${VK_API_BASE}/${method}`;
    const formParams = new URLSearchParams();
    formParams.append('v', VK_API_VERSION);
    formParams.append('access_token', tokenToUse);

    for (const [k, v] of Object.entries(cleanParams)) {
      if (v !== undefined && v !== null) {
        formParams.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
      }
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formParams.toString(),
    });

    const data = await res.json();

    if (data.error) {
      // Automatic fallback for VK API keyboard errors (code 912, 100, 911, etc.)
      const errCode = data.error.error_code;
      const errMsg = String(data.error.error_msg || '').toLowerCase();
      const isKeyboardError =
        errCode === 912 ||
        errCode === 911 ||
        (errCode === 100 && errMsg.includes('keyboard')) ||
        errMsg.includes('keyboard') ||
        errMsg.includes('chat bot feature');

      if (method === 'messages.send' && cleanParams.keyboard && isKeyboardError) {
        console.warn(
          `[VK Bot] ⚠️ Внимание: Ошибка клавиатуры VK API (${errCode}: ${data.error.error_msg}). ` +
          `Автоматически отправляем ответ в текстовом режиме без кнопок. ` +
          `Для включения кнопок: Сообщество -> Управление -> Сообщения -> Настройки для бота -> Возможности ботов: Включены.`
        );
        const fallbackParams = { ...cleanParams };
        const textMenu = keyboardToTextMenu(fallbackParams.keyboard);
        delete fallbackParams.keyboard;
        if (textMenu && !String(fallbackParams.message || '').includes('Меню команд')) {
          fallbackParams.message = `${fallbackParams.message || ''}${textMenu}`;
        }
        return callVk(method, fallbackParams, tokenToUse);
      }

      if (errCode === 901 || errCode === 902) {
        console.warn(
          `[VK Bot] ⚠️ Пользователь ${cleanParams.peer_id} еще не разрешил сообщения от группы или не написал /start боту.`
        );
      }

      console.warn(`[VK API Error] ${method}:`, data.error.error_msg || data.error);
      return { ok: false, error: data.error };
    }

    return { ok: true, result: data.response };
  } catch (err) {
    console.warn(`[VK API Exception] ${method}:`, err.message);
    return { ok: false, error: { error_msg: err.message } };
  }
}

/**
 * Read VK user notification preferences (active or muted) from memory/Supabase
 */
export async function getVkUserPrefs(peerId, fallbackMeta = {}) {
  const id = String(cleanVkPeerId(peerId));
  if (vkUserPrefsStore.has(id)) {
    return vkUserPrefsStore.get(id);
  }

  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    try {
      const { data, error } = await supabase
        .from('tg_subscriptions')
        .select('*')
        .eq('chat_id', `vk_${id}`)
        .maybeSingle();
      if (!error && data) {
        const prefs = {
          peer_id: id,
          first_name: data.first_name || fallbackMeta.first_name || 'Пользователь VK',
          username: data.username || fallbackMeta.username || '',
          directions: Array.isArray(data.directions) ? data.directions : [...ALL_DIRECTION_IDS],
          sub_tracks: Array.isArray(data.sub_tracks) ? data.sub_tracks : [],
          is_active: Boolean(data.is_active),
          subscribed_at: data.updated_at || new Date().toISOString(),
        };
        vkUserPrefsStore.set(id, prefs);
        if (prefs.is_active) {
          vkSubscribers.set(id, prefs);
          mutedVkSubscribers.delete(id);
        } else {
          vkSubscribers.delete(id);
          mutedVkSubscribers.add(id);
        }
        return prefs;
      }
    } catch {}
  }

  if (vkSubscribers.has(id)) {
    const existing = vkSubscribers.get(id);
    vkUserPrefsStore.set(id, existing);
    return existing;
  }

  return {
    peer_id: id,
    first_name: fallbackMeta.first_name || 'Пользователь VK',
    username: fallbackMeta.username || '',
    directions: [...ALL_DIRECTION_IDS],
    sub_tracks: ALL_DIRECTION_IDS.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []),
    is_active: false,
    subscribed_at: new Date().toISOString(),
  };
}

/**
 * Register a user as a VK push subscriber (synced with Supabase & in-memory)
 */
export async function registerVkSubscriber(peerId, meta = {}) {
  const cleanId = cleanVkPeerId(peerId);
  const id = String(cleanId);
  const existing = vkUserPrefsStore.get(id) || vkSubscribers.get(id);
  const isActive = meta.is_active !== undefined ? Boolean(meta.is_active) : meta.is_active !== false;
  const directions = Array.isArray(meta.directions)
    ? meta.directions
    : existing?.directions?.length
    ? existing.directions
    : [...ALL_DIRECTION_IDS];
  const subTracks = Array.isArray(meta.sub_tracks)
    ? meta.sub_tracks
    : directions.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []);

  const sub = {
    peer_id: id,
    first_name: meta.first_name || existing?.first_name || 'Пользователь VK',
    username: meta.username || existing?.username || '',
    directions,
    sub_tracks: subTracks,
    subscribed_at: new Date().toISOString(),
    is_active: isActive,
  };

  vkUserPrefsStore.set(id, sub);
  if (isActive) {
    vkSubscribers.set(id, sub);
    mutedVkSubscribers.delete(id);
  } else {
    vkSubscribers.delete(id);
    mutedVkSubscribers.add(id);
  }

  try {
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
      const row = {
        chat_id: `vk_${id}`,
        username: sub.username || '',
        first_name: sub.first_name,
        directions: sub.directions,
        sub_tracks: sub.sub_tracks,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      };
      await supabase.from('tg_subscriptions').upsert(row, { onConflict: 'chat_id' });
    }
  } catch {
    // Graceful offline fallback
  }

  return sub;
}

/**
 * Unregister a VK push subscriber (disables pushes while keeping direction selections)
 */
export async function unregisterVkSubscriber(peerId) {
  const id = String(cleanVkPeerId(peerId));
  const existing = vkUserPrefsStore.get(id) || vkSubscribers.get(id);
  const nowIso = new Date().toISOString();
  const deleted = vkSubscribers.delete(id);
  mutedVkSubscribers.add(id);
  vkUserPrefsStore.set(id, {
    peer_id: id,
    first_name: existing?.first_name || 'Пользователь VK',
    username: existing?.username || '',
    directions: Array.isArray(existing?.directions) ? existing.directions : [...ALL_DIRECTION_IDS],
    sub_tracks: Array.isArray(existing?.sub_tracks)
      ? existing.sub_tracks
      : ALL_DIRECTION_IDS.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []),
    subscribed_at: nowIso,
    is_active: false,
  });

  try {
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
      await supabase
        .from('tg_subscriptions')
        .update({ is_active: false, updated_at: nowIso })
        .eq('chat_id', `vk_${id}`);
      await supabase
        .from('tg_subscriptions')
        .update({ is_active: false, updated_at: nowIso })
        .eq('chat_id', id);
    }
  } catch {
    // Graceful offline fallback
  }

  return Boolean(deleted || existing);
}

/**
 * Check if a user has allowed messages from the VK community
 * Method: messages.isMessagesFromGroupAllowed
 */
export async function isMessagesFromGroupAllowed(userId, groupId = VK_GROUP_ID, token = VK_BOT_TOKEN) {
  const cleanUserId = cleanVkPeerId(userId);
  const cleanGroupId = Number(String(groupId).replace(/^-/, '')) || String(groupId).replace(/^-/, '');

  const tokenToUse =
    token ||
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  if (!tokenToUse) {
    return { ok: true, is_allowed: true, mock: true };
  }

  const res = await callVk(
    'messages.isMessagesFromGroupAllowed',
    {
      group_id: cleanGroupId,
      user_id: cleanUserId,
    },
    tokenToUse
  );

  if (res.ok && res.result) {
    const isAllowed = res.result.is_allowed === 1;
    return { ok: true, is_allowed: isAllowed, raw: res.result };
  }

  return { ok: false, is_allowed: false, error: res.error };
}

/**
 * Send a notification message to a VK user / subscriber
 * Handles: peer_id normalization, HTML tag stripping, random_id generation,
 * interactive keyboard, permissions check and friendly Russian error mapping.
 */
export async function sendVkNotification(peerId, text, options = {}, token = VK_BOT_TOKEN) {
  const cleanPeerId = cleanVkPeerId(peerId);
  if (!cleanPeerId) {
    return { ok: false, error: 'Не указан корректный peer_id получателя' };
  }

  const tokenToUse =
    token ||
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  // Optional permission check before sending
  if (options.checkPermission && tokenToUse) {
    const perm = await isMessagesFromGroupAllowed(cleanPeerId, options.group_id || VK_GROUP_ID, tokenToUse);
    if (perm.ok && perm.is_allowed === false) {
      return {
        ok: false,
        error: 'Пользователь еще не разрешил сообщения от группы ВКонтакте. Перейдите в диалог с ботом и отправьте /subscribe.',
        code: 901,
      };
    }
  }

  const cleanMessage = cleanHtmlForVk(text);
  const randomId = options.random_id || Math.floor(Math.random() * 2147483647);
  const keyboard = options.keyboard !== undefined ? options.keyboard : createVkKeyboard({
    inline: true,
    buttons: [
      [{ label: '🚀 Открыть в Mini App', app_id: VK_APP_ID }],
      ...(options.applyUrl ? [[{ label: '🔗 Откликнуться на вакансию', link: options.applyUrl }]] : []),
      [
        { label: '💼 Вакансии', payload: { cmd: 'vacancies' }, color: 'primary' },
        { label: '🔔 Подписка', payload: { cmd: 'subscribe' }, color: 'secondary' },
      ],
    ],
  });

  const res = await callVk(
    'messages.send',
    {
      peer_id: cleanPeerId,
      random_id: randomId,
      message: cleanMessage,
      ...(keyboard ? { keyboard } : {}),
    },
    tokenToUse
  );

  if (res.ok) {
    return { ok: true, messageId: res.result };
  }

  const errCode = res.error?.error_code;
  let friendlyError = res.error?.error_msg || String(res.error || 'Ошибка отправки');
  if (errCode === 901 || errCode === 902) {
    friendlyError = 'Пользователь еще не разрешил сообщения от сообщества ВКонтакте. Перейдите в диалог с ботом и отправьте /subscribe.';
  }

  return { ok: false, error: friendlyError, errorCode: errCode };
}

/**
 * Synchronize subscribers from recent VK conversations (discovers active dialogues)
 */
export async function syncSubscribersFromVkConversations(token = VK_BOT_TOKEN) {
  const tokenToUse =
    token ||
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  if (!tokenToUse) return 0;

  try {
    const res = await callVk('messages.getConversations', { count: 100 }, tokenToUse);
    if (!res.ok || !res.result || !Array.isArray(res.result.items)) {
      return 0;
    }

    // Load existing VK rows from Supabase first so we NEVER override is_active: false opt-outs
    const knownVkRows = new Map();
    try {
      if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
        const { data: existingRows } = await supabase
          .from('tg_subscriptions')
          .select('chat_id, is_active')
          .like('chat_id', 'vk_%');
        if (Array.isArray(existingRows)) {
          for (const row of existingRows) {
            const chatKey = String(row.chat_id || '');
            const isActiveRow = Boolean(row.is_active);
            knownVkRows.set(chatKey, isActiveRow);
            const numericId = chatKey.replace(/^vk_/, '');
            if (!isActiveRow && numericId) {
              mutedVkSubscribers.add(numericId);
            }
          }
        }
      }
    } catch {}

    let syncedCount = 0;
    for (const item of res.result.items) {
      const conv = item.conversation;
      if (!conv) continue;
      const peer = conv.peer;
      const canWrite = conv.can_write?.allowed;

      if (peer && peer.type === 'user' && peer.id > 0 && canWrite) {
        const idStr = String(peer.id);
        const existing = vkSubscribers.get(idStr);
        if (knownVkRows.has(`vk_${idStr}`) || mutedVkSubscribers.has(idStr)) {
          continue;
        }
        if (!existing || !existing.is_active) {
          console.log(`[VK Bot] 🔍 Обнаружен активный диалог с пользователем VK ${idStr}, регистрируем подписку...`);
          await registerVkSubscriber(peer.id, {
            first_name: 'Пользователь VK',
          });
          syncedCount++;
        }
      }
    }
    if (syncedCount > 0) {
      console.log(`[VK Bot] ✅ Синхронизировано ${syncedCount} пользователей из активных диалогов VK.`);
    }
    return syncedCount;
  } catch (err) {
    console.warn('[VK Bot] syncSubscribersFromVkConversations warning:', err.message);
    return 0;
  }
}

/**
 * Get latest active VK user for automatic ID detection in browser
 */
export async function getLatestVkUser(token = VK_BOT_TOKEN) {
  const tokenToUse =
    token ||
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  if (tokenToUse) {
    try {
      const res = await callVk('messages.getConversations', { count: 10 }, tokenToUse);
      if (res.ok && res.result && Array.isArray(res.result.items)) {
        for (const item of res.result.items) {
          const peer = item.conversation?.peer;
          if (peer && peer.type === 'user' && peer.id > 0) {
            let firstName = 'Пользователь VK';
            let lastName = '';
            try {
              const uRes = await callVk('users.get', { user_ids: peer.id }, tokenToUse);
              if (uRes.ok && Array.isArray(uRes.result) && uRes.result[0]) {
                firstName = uRes.result[0].first_name || firstName;
                lastName = uRes.result[0].last_name || '';
              }
            } catch {}

            return {
              ok: true,
              peerId: peer.id,
              firstName,
              lastName,
              fullName: `${firstName} ${lastName}`.trim(),
            };
          }
        }
      }
    } catch (e) {
      console.warn('[VK Bot] getLatestVkUser VK API warning:', e.message);
    }
  }

  const subs = Array.from(vkSubscribers.values()).filter((s) => s.is_active);
  if (subs.length > 0) {
    const latest = subs[subs.length - 1];
    return {
      ok: true,
      peerId: Number(latest.peer_id) || latest.peer_id,
      firstName: latest.first_name || 'Пользователь VK',
      fullName: latest.first_name || 'Пользователь VK',
    };
  }

  return { ok: false, error: 'Пока нет входящих диалогов от пользователей VK' };
}

/**
 * Get all active VK subscribers
 */
export async function getVkSubscribers() {
  if (supabase && process.env.NODE_ENV !== 'test') {
    try {
      const { data, error } = await supabase.from('tg_subscriptions').select('*').eq('is_active', true);
      if (error) {
        console.warn('[VK Bot] Supabase error in getVkSubscribers:', error.message);
      }
      if (data && Array.isArray(data)) {
        const activeIds = new Set();
        for (const row of data) {
          const rawChatId = String(row.chat_id || '').trim();
          if (rawChatId.startsWith('vk_')) {
            const cleanId = cleanVkPeerId(rawChatId);
            const pid = String(cleanId);
            if (!pid) continue;
            activeIds.add(pid);
            const dirs = Array.isArray(row.directions) && row.directions.length > 0
              ? row.directions
              : ['frontend', 'backend', 'mobile', 'qa', 'devops', 'data_science'];
            const tracks = Array.isArray(row.sub_tracks) && row.sub_tracks.length > 0
              ? row.sub_tracks
              : ['react', 'python', 'nodejs', 'golang', 'auto_qa', 'cicd_docker'];
            vkSubscribers.set(pid, {
              peer_id: pid,
              first_name: row.first_name || 'Пользователь VK',
              username: row.username || '',
              directions: dirs,
              sub_tracks: tracks,
              subscribed_at: row.updated_at || new Date().toISOString(),
              is_active: true,
            });
          }
        }
        for (const [pid, sub] of vkSubscribers.entries()) {
          if (!activeIds.has(pid)) {
            sub.is_active = false;
          }
        }
      }
    } catch (e) {
      console.warn('[VK Bot] Exception in getVkSubscribers:', e.message);
    }
  }
  return Array.from(vkSubscribers.values()).filter((s) => s.is_active);
}

// Cache of already notified VK subscribers to prevent duplicates on recurring scans
export const notifiedVkKeys = new Set();

export function clearVkNotifiedCache() {
  notifiedVkKeys.clear();
}

/**
 * Notify all VK subscribers about matching vacancies from monitoring
 */
export async function notifyVkSubscribers(vacancies = [], token = VK_BOT_TOKEN) {
  if (!vacancies || vacancies.length === 0) return 0;
  const subscribers = await getVkSubscribers();
  if (subscribers.length === 0) {
    console.log('[VK Notifier] Нет активных VK-подписчиков для рассылки.');
    return 0;
  }

  console.log(`[VK Notifier] Рассылка по ${subscribers.length} активным VK-подписчикам (кандидатов: ${vacancies.length})...`);
  let sentCount = 0;

  for (const sub of subscribers) {
    const cleanPeerId = cleanVkPeerId(sub.peer_id);
    if (!cleanPeerId) continue;

    const subDirs = Array.isArray(sub.directions) ? sub.directions : [];
    const subTracks = Array.isArray(sub.sub_tracks) ? sub.sub_tracks : [];

    // Filter vacancies matching this subscriber's preferences
    const matching = vacancies.filter((vac) => {
      if (!vac) return false;
      if (subDirs.length === 0 && subTracks.length === 0) return true;
      const vacDir = vac.directionId || vac.direction;
      const vacSub = vac.subTrackId || vac.sub_track;
      if (!vacDir && !vacSub) return true;

      const dirMatch = vacDir ? subDirs.includes(vacDir) : false;
      const trackMatch = vacSub ? subTracks.includes(vacSub) : false;

      if (subDirs.length > 0 && vacDir) {
        return dirMatch;
      }
      return dirMatch || trackMatch;
    });

    // Send up to 2 unnotified matching vacancies per subscriber
    let sentForSub = 0;
    for (const vac of matching) {
      if (sentForSub >= 2) break;

      const dedupeKey = `${cleanPeerId}_${vac.id || vac.title || vac.url}`;
      if (notifiedVkKeys.has(dedupeKey)) continue;

      const srcCat = getVacancySourceCategoryBot(vac);
      const sourceChannel = resolveChannelHandle(vac.sourceChannel || vac.channel, vac.company);
      const applyUrl = vac.applyUrl || vac.url || PUBLIC_WEB_URL;
      const tgPostUrl =
        vac.sourcePostUrl && vac.sourcePostUrl.includes('t.me/')
          ? vac.sourcePostUrl
          : applyUrl.includes('t.me/')
          ? applyUrl
          : '';
      const primaryUrl = srcCat === 'telegram' && tgPostUrl ? tgPostUrl : applyUrl;
      const linkBtnLabel =
        srcCat === 'telegram' && tgPostUrl
          ? 'К посту в TG →'
          : srcCat === 'hh'
          ? 'Открыть на hh.ru'
          : srcCat === 'habr'
          ? 'На Хабр Карьере'
          : 'На сайт компании';
      const cleanTitle = normalizeVacancyTitle(vac.title || '', vac.description || '', vac.company);
      const deadlineLine =
        vac.recruitmentType === 'scheduled' && vac.applicationDeadline
          ? `\nНабор: ${vac.applicationDeadline}`
          : '';

      const msg =
        `Новая стажировка · ${vac.company}\n\n` +
        `${cleanTitle}\n` +
        `${formatSalary(vac.salary)} · ${formatLocation(vac)}${deadlineLine}\n` +
        `Источник: ${sourceChannel}\n\n` +
        `${srcCat === 'telegram' && tgPostUrl ? 'К посту в TG' : 'Отклик'}: ${primaryUrl}`;

      try {
        const res = await sendVkNotification(
          cleanPeerId,
          msg,
          {
            applyUrl: primaryUrl,
            keyboard: createVkKeyboard({
              inline: true,
              buttons: [
                [
                  { label: 'Открыть в Mini App', app_id: VK_APP_ID },
                ],
                [
                  { label: linkBtnLabel, link: primaryUrl },
                ],
                [
                  { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
                  { label: 'Уведомления', payload: { cmd: 'notifications' }, color: 'secondary' },
                ],
              ],
            }),
          },
          token
        );

        if (res.ok) {
          notifiedVkKeys.add(dedupeKey);
          sentForSub++;
          sentCount++;
          console.log(`[VK Notifier] ✅ Пуш доставлен подписчику vk_${cleanPeerId} (${vac.company} — ${vac.title})`);
        } else {
          console.warn(`[VK Notifier] ⚠️ Не удалось отправить пуш vk_${cleanPeerId}: ${res.error || 'Unknown'}`);
          if (res.errorCode === 901 || res.errorCode === 902) {
            // User hasn't allowed messages; break to avoid wasting rate limit on subsequent vacancies
            break;
          }
        }
      } catch (sendErr) {
        console.error(`[VK Notifier] ❌ Ошибка отправки пуша vk_${cleanPeerId}:`, sendErr.message);
      }
    }
  }

  return sentCount;
}

export const notifyVkSubscribersAboutNewVacancies = notifyVkSubscribers;

// Direction aliases dictionary for Russian & English commands (shared with Telegram bot)
export const VK_DIRECTION_ALIASES = DIRECTION_ALIASES;

/**
 * Send company details and open vacancies to a VK user
 */
export async function sendVkCompanyDetails(peerId, targetCompany, token = VK_BOT_TOKEN, finish = (x) => x) {
  const allVacancies = await getActiveInternships();
  const companyVacancies = allVacancies.filter(
    (v) =>
      (v.companyId || '').toLowerCase() === targetCompany.id ||
      (v.company || '').toLowerCase().includes(targetCompany.shortName.toLowerCase()) ||
      findCompanyByQuery(v.company)?.id === targetCompany.id
  );

  let text = `${targetCompany.name} · ${companyVacancies.length}\n`;
  text += `${targetCompany.description}\n\n`;

  if (companyVacancies.length > 0) {
    companyVacancies.slice(0, 4).forEach((v, idx) => {
      const applyUrl = v.applyUrl || v.url || PUBLIC_WEB_URL;
      const srcCat = getVacancySourceCategoryBot(v);
      const tgPostUrl =
        v.sourcePostUrl && v.sourcePostUrl.includes('t.me/')
          ? v.sourcePostUrl
          : applyUrl.includes('t.me/')
          ? applyUrl
          : '';
      const cleanTitle = normalizeVacancyTitle(v.title || '', v.description || '', targetCompany.name);
      const deadlinePart =
        v.recruitmentType === 'scheduled' && v.applicationDeadline
          ? ` · ${v.applicationDeadline}`
          : '';
      text += `${idx + 1}. ${cleanTitle}\n`;
      text += `${formatSalary(v.salary)} · ${formatLocation(v)}${deadlinePart}\n`;
      text += srcCat === 'telegram' && tgPostUrl ? `К посту в TG → ${tgPostUrl}\n\n` : `Вакансия → ${applyUrl}\n\n`;
    });
  } else {
    text += `Открытых позиций сейчас нет — канал ${targetCompany.channel} отслеживается автоматически.\n\n`;
  }

  text += `Mini App: https://vk.com/app${VK_APP_ID}`;

  const keyboard = createVkKeyboard({
    inline: true,
    buttons: [
      [{ label: 'Открыть в Mini App', app_id: VK_APP_ID }],
      [
        { label: '← К компаниям', payload: { cmd: 'companies' }, color: 'secondary' },
        { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
      ],
    ],
  });

  const reply = {
    peer_id: peerId,
    random_id: Math.floor(Math.random() * 2147483647),
    message: text,
    keyboard,
  };

  if (token) {
    await callVk('messages.send', reply, token);
  }
  userMenuState.set(String(peerId), 'companies');
  return finish({ ok: true, type: 'company_details', company: targetCompany.id, reply });
}

/**
 * Interactive notification settings screen for VK bot
 */
export async function sendVkNotificationSettings(
  peerId,
  fallbackMeta = {},
  token = VK_BOT_TOKEN,
  finish = (x) => x,
  conversationMessageId = null
) {
  const cleanId = cleanVkPeerId(peerId);
  let prefs = await getVkUserPrefs(peerId, fallbackMeta);
  if (!vkUserPrefsStore.has(String(cleanId))) {
    prefs = await registerVkSubscriber(peerId, {
      ...fallbackMeta,
      directions: prefs.directions,
      sub_tracks: prefs.sub_tracks,
      is_active: false,
    });
  }

  const selectedDirs = Array.isArray(prefs.directions) ? prefs.directions : [];
  const selectedNames = selectedDirs.map((id) => SHORT_DIRECTION_LABELS[id]).filter(Boolean);
  const text =
    `Уведомления IT-Старт · ${prefs.is_active ? 'включены' : 'отключены'}\n\n` +
    `Направления (${selectedDirs.length}/${ALL_DIRECTION_IDS.length}): ${
      selectedNames.length > 0 ? selectedNames.join(' · ') : 'не выбраны'
    }\n` +
    `Отмечайте треки ниже — настройки сохраняются сразу.` +
    (prefs.is_active && selectedDirs.length === 0 ? '\n\nВыберите хотя бы одно направление.' : '');

  const keyboard = buildVkNotificationKeyboard(prefs);
  const { reply } = await sendVkOrEdit(peerId, text, keyboard, token, conversationMessageId);
  userMenuState.set(String(peerId), 'main');
  return finish({ ok: true, type: 'notifications', prefs, reply });
}

/**
 * Handle incoming VK message and produce reply payload
 * Supports both VK API v5.199 formats:
 * - Update object: { type: 'message_new', object: { message: {...}, client_info: {...} } }
 * - Direct object: { message: {...}, client_info: {...} }
 * - Flat message: { peer_id: 123, text: '...', payload: '...' }
 */
export async function handleVkMessage(rawInput, token = VK_BOT_TOKEN) {
  if (!rawInput) return { ok: false, error: 'Empty message' };

  const message =
    rawInput.object?.message ||
    rawInput.message ||
    rawInput.object ||
    rawInput;

  const peerId =
    message.peer_id ||
    message.from_id ||
    message.user_id ||
    rawInput.peer_id ||
    rawInput.from_id ||
    rawInput.user_id ||
    rawInput.object?.peer_id ||
    rawInput.object?.user_id;

  if (!peerId) return { ok: false, error: 'Missing peer_id' };

  // State helpers for auto-subscription (evaluated after parsing command below)
  const cleanPeerIdStr = String(cleanVkPeerId(peerId));
  const existingSub = vkUserPrefsStore.get(cleanPeerIdStr) || vkSubscribers.get(cleanPeerIdStr);
  const eventId = message.event_id || rawInput.event_id || rawInput.object?.event_id;
  const isCallbackEvent = Boolean(
    rawInput._isMessageEvent || message._isMessageEvent || rawInput.type === 'message_event' || eventId
  );
  const rawCmid =
    message.conversation_message_id || rawInput.conversation_message_id || rawInput.object?.conversation_message_id || null;
  // Only edit in-place when handling an inline callback event (never try to edit a user's incoming text message)
  const conversationMessageId = isCallbackEvent ? rawCmid : null;

  // Acknowledge inline callback button event once to dismiss loading spinner in VK app
  if (eventId && token) {
    const userId = message.user_id || rawInput.user_id || rawInput.object?.user_id || peerId;
    callVk('messages.sendMessageEventAnswer', { event_id: eventId, user_id: userId, peer_id: peerId }, token).catch(() => {});
  }

  const finish = (obj) => {
    if (eventId && obj && typeof obj === 'object') {
      obj.event_id = eventId;
      obj.eventAcknowledged = true;
    }
    return obj;
  };

  // Strip VK group/user mention prefix: [club12345|@name] or [public12345|Name] or @name
  const textRaw = (message.text || rawInput.text || '')
    .replace(/^\[(?:club|public|id)\d+\|[^\]]+\]\s*/i, '')
    .replace(/^@[\w.\-_]+\s*/i, '')
    .trim();
  const textLower = textRaw.toLowerCase();
  const textClean = textLower.replace(/[!.,?]+$/g, '').trim();
  const strippedText = textLower
    .replace(/^[\p{Extended_Pictographic}\p{Emoji}\p{Symbol}\s_.-]+/u, '')
    .replace(/[!.,?]+$/g, '')
    .trim();

  // Extract and parse payload from both message and event object formats
  const rawPayload =
    message.payload ??
    rawInput.payload ??
    rawInput.object?.payload ??
    rawInput.object?.message?.payload;

  let payload = null;
  if (rawPayload) {
    if (typeof rawPayload === 'object') {
      payload = rawPayload;
    } else if (typeof rawPayload === 'string') {
      try {
        payload = JSON.parse(rawPayload);
        // Handle double-encoded JSON strings from VK
        if (typeof payload === 'string') {
          try {
            payload = JSON.parse(payload);
          } catch {}
        }
      } catch {
        payload = null;
      }
    }
  }

  let cmd = payload?.cmd || payload?.command || payload?.button || '';

  // Support contextual numeric command shortcuts based on active menu screen
  const numMatch = textClean.match(/^(?:\[(\d+)\]|(\d+)\.?)$/);
  const num = numMatch ? parseInt(numMatch[1] || numMatch[2], 10) : null;

  // Support returning to main menu on 0 or 'назад' / 'главная'
  if (!cmd && (num === 0 || textClean === '0' || strippedText === 'назад' || strippedText === 'главная' || strippedText === 'в меню' || strippedText === 'меню')) {
    cmd = 'start';
  }

  if (!cmd && num !== null && num >= 1 && num <= 10) {
    const currentMenu = userMenuState.get(String(peerId)) || 'main';

    if (currentMenu === 'vacancies') {
      const dirs = ['frontend', 'backend', 'mobile', 'data_science', 'qa', 'devops'];
      if (num >= 1 && num <= 6) {
        payload = { cmd: 'direction', id: dirs[num - 1] };
        cmd = 'direction';
      } else if (num === 7) {
        cmd = 'companies';
      } else if (num === 8) {
        cmd = 'site';
      }
    } else if (currentMenu === 'companies') {
      const compIds = ['t1', 'kontur', 'tbank', 'directum', 'yandex', 'ozon', 'sber', 'avito', 'vk'];
      if (num >= 1 && num <= 9) {
        payload = { cmd: 'company', id: compIds[num - 1] };
        cmd = 'company';
      } else if (num === 10) {
        cmd = 'vacancies';
      }
    } else {
      // Main menu shortcuts:
      if (num === 1) cmd = 'vacancies';
      else if (num === 2) cmd = 'companies';
      else if (num === 3) cmd = 'roadmaps';
      else if (num === 4) cmd = 'questions';
      else if (num === 5) cmd = 'notifications';
      else if (num === 6) cmd = 'site';
      else if (num === 7) cmd = 'status';
      else if (num === 8) cmd = 'help';
      else if (num === 9) cmd = 'id';
      else if (num === 10) cmd = 'scan';
    }
  }

  const isGreeting =
    strippedText === 'здравствуйте' ||
    strippedText === 'здравствуй' ||
    strippedText === 'добрый день' ||
    strippedText === 'добрый вечер' ||
    strippedText === 'доброе утро' ||
    strippedText === 'приветствую' ||
    strippedText === 'салют' ||
    strippedText === 'хай' ||
    strippedText === 'ку' ||
    strippedText.startsWith('здравствуй') ||
    strippedText.startsWith('добрый день') ||
    strippedText.startsWith('добрый вечер') ||
    strippedText.startsWith('доброе утро') ||
    strippedText.startsWith('приветствую');

  const hasAttachmentsNoText =
    (!textClean || textClean.length === 0) &&
    (Boolean(message.attachments?.length) || Boolean(rawInput.attachments?.length) || !cmd);

  // 0. Notification Settings & Interactive Toggles
  if (
    cmd === 'notifications' ||
    textClean === '/notifications' ||
    textClean === '/settings' ||
    strippedText === 'уведомления' ||
    strippedText === 'настроить уведомления' ||
    strippedText === 'настройки уведомлений'
  ) {
    return sendVkNotificationSettings(peerId, {}, token, finish, conversationMessageId);
  }

  if (cmd === 'notify_toggle') {
    const prefs = await getVkUserPrefs(peerId);
    if (prefs.is_active) {
      await unregisterVkSubscriber(peerId);
    } else {
      const nextDirs =
        Array.isArray(prefs.directions) && prefs.directions.length > 0
          ? prefs.directions
          : [...ALL_DIRECTION_IDS];
      await registerVkSubscriber(peerId, {
        ...prefs,
        directions: nextDirs,
        is_active: true,
      });
    }
    return sendVkNotificationSettings(peerId, {}, token, finish, conversationMessageId);
  }

  if (cmd === 'notify_dir' && payload?.id) {
    const prefs = await getVkUserPrefs(peerId);
    const set = new Set(Array.isArray(prefs.directions) ? prefs.directions : []);
    if (set.has(payload.id)) set.delete(payload.id);
    else set.add(payload.id);
    const nextDirs = ALL_DIRECTION_IDS.filter((id) => set.has(id));
    await registerVkSubscriber(peerId, {
      ...prefs,
      directions: nextDirs,
      is_active: prefs.is_active,
    });
    return sendVkNotificationSettings(peerId, {}, token, finish, conversationMessageId);
  }

  if (cmd === 'notify_all') {
    const prefs = await getVkUserPrefs(peerId);
    await registerVkSubscriber(peerId, {
      ...prefs,
      directions: [...ALL_DIRECTION_IDS],
      is_active: prefs.is_active,
    });
    return sendVkNotificationSettings(peerId, {}, token, finish, conversationMessageId);
  }

  if (cmd === 'notify_clear') {
    const prefs = await getVkUserPrefs(peerId);
    await registerVkSubscriber(peerId, {
      ...prefs,
      directions: [],
      sub_tracks: [],
      is_active: false,
    });
    return sendVkNotificationSettings(peerId, {}, token, finish, conversationMessageId);
  }

  // 1. «Начать» / /start / Привет / Меню / Старт / Здравствуйте / Стикеры
  if (
    cmd === 'start' ||
    strippedText === 'начать' ||
    strippedText === 'старт' ||
    textClean.startsWith('/start') ||
    textClean === 'start' ||
    strippedText === 'привет' ||
    strippedText === 'меню' ||
    textClean === 'hello' ||
    isGreeting ||
    hasAttachmentsNoText
  ) {
    const startArg = textClean.startsWith('/start ') ? textClean.slice(7).trim() : '';
    const firstName = message.from?.first_name || rawInput.from?.first_name || rawInput.first_name || 'Студент';
    const username = message.from?.username || rawInput.from?.username || rawInput.username || '';

    const prefs = await getVkUserPrefs(peerId, { first_name: firstName, username });
    const isKnownUser = vkUserPrefsStore.has(cleanPeerIdStr) || mutedVkSubscribers.has(cleanPeerIdStr);
    const targetIsActive = isKnownUser ? prefs.is_active : startArg !== 'auth';

    const syncedSub = await registerVkSubscriber(peerId, {
      first_name: firstName,
      username,
      directions: isKnownUser ? prefs.directions : undefined,
      sub_tracks: isKnownUser ? prefs.sub_tracks : undefined,
      is_active: targetIsActive,
    });

    if (startArg === 'notifications' || startArg === 'notify' || startArg === 'settings') {
      return sendVkNotificationSettings(peerId, { first_name: firstName, username }, token, finish, null);
    }

    const notifyLine = syncedSub.is_active ? 'включены' : 'отключены';

    const welcomeText =
      `IT-Старт · Привет, ${firstName}!\n\n` +
      `Стажировки и Junior-вакансии с сайтов компаний, hh.ru, Хабра и Telegram-каналов.\n` +
      `Уведомления: ${notifyLine} · ID ${cleanPeerIdStr}\n` +
      `Включить или отключить подписку можно кнопкой «Уведомления» (или /notifications).`;

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: welcomeText,
      keyboard: MAIN_VK_KEYBOARD,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'start', reply });
  }

  // Auto-subscribe completely new users on normal browsing commands (not notification/auth toggles)
  if (
    !existingSub &&
    !mutedVkSubscribers.has(cleanPeerIdStr) &&
    cmd !== 'unsubscribe' &&
    textClean !== '/unsubscribe' &&
    strippedText !== 'отписаться'
  ) {
    const firstName =
      message.from?.first_name ||
      rawInput.from?.first_name ||
      rawInput.first_name ||
      'Пользователь VK';
    const username =
      message.from?.username ||
      rawInput.from?.username ||
      rawInput.username ||
      '';
    registerVkSubscriber(peerId, { first_name: firstName, username }).catch((e) =>
      console.warn('[VK Bot Auto-Sub]', e.message)
    );
  }

  // 1.9 «Дедлайны» / /deadlines / Мои дедлайны
  if (
    cmd === 'deadlines' ||
    textClean === '/deadlines' ||
    strippedText === 'дедлайны' ||
    strippedText === 'мои дедлайны' ||
    strippedText === 'отклики' ||
    strippedText === 'мои отклики' ||
    strippedText === 'напоминания'
  ) {
    const items = await getUserUpcomingDeadlines(`vk_${cleanPeerIdStr}`);
    let text = '';
    if (items.length === 0) {
      text =
        `Мои дедлайны\n\n` +
        `Активных дедлайнов пока нет.\n` +
        `Откройте отклики в Mini App и нажмите «Добавить дедлайн» — бот напомнит за 7, 3, 1 день и в день сдачи.`;
    } else {
      text = `Мои дедлайны · ${items.length}\n\n`;
      items.slice(0, 10).forEach((item, idx) => {
        const cleanTitle = normalizeVacancyTitle(item.title || '', '', item.company || '') || item.title || 'Стажировка';
        const daysLabel =
          item.daysLeft === 0
            ? 'Дедлайн сегодня'
            : item.daysLeft === 1
            ? 'Дедлайн завтра'
            : item.daysLeft === 3
            ? 'Осталось 3 дня'
            : item.daysLeft === 7
            ? 'Через 7 дней'
            : `Осталось ${item.daysLeft} дн.`;
        text += `${idx + 1}. ${item.company || 'Компания'} — ${cleanTitle}\n`;
        text += `   ${item.humanDate} · ${daysLabel}\n`;
        if (item.deadlineAction) {
          text += `   ${item.deadlineAction}\n`;
        }
        text += '\n';
      });
      text += `Напоминания приходят автоматически: за 7, 3, 1 день и в день дедлайна.`;
    }

    const kb = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть в Mini App', app_id: VK_APP_ID }],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Уведомления', payload: { cmd: 'notifications' }, color: 'secondary' },
        ],
      ],
    });

    const { reply } = await sendVkOrEdit(peerId, text, kb, token, conversationMessageId);
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'deadlines', count: items.length, reply });
  }

  // 2.0 Filters picker inline screen
  if (cmd === 'vacfilters') {
    const f = String(payload?.filter || 'all').toLowerCase();
    const s = String(payload?.source || 'all').toLowerCase();
    const text = `Фильтры стажировок\n\nНаправление / сегмент: ${f}\nИсточник: ${s}`;
    const kb = buildVkFiltersKeyboard(f, s);
    const { reply } = await sendVkOrEdit(peerId, text, kb, token, conversationMessageId);
    userMenuState.set(String(peerId), 'vacancies');
    return finish({ ok: true, type: 'vacfilters', reply });
  }

  // 2. «Стажировки» / /vacancies / Вакансии
  if (
    cmd === 'vacancies' ||
    textClean.startsWith('/vacancies') ||
    strippedText === 'стажировки' ||
    strippedText.startsWith('стажировки ') ||
    strippedText === 'вакансии' ||
    strippedText.startsWith('вакансии ') ||
    strippedText === 'каталог' ||
    strippedText.startsWith('каталог ')
  ) {
    const parts = textRaw.split(/\s+/);
    const hasTextArg =
      parts.length > 1 && (textRaw.startsWith('/') || !/^\p{Extended_Pictographic}/u.test(parts[0]));
    const arg = hasTextArg ? parts.slice(1).join(' ').trim().toLowerCase() : '';
    const normalizedFilter = String(payload?.filter || arg || 'all').toLowerCase();
    const normalizedSource = ['official', 'hh', 'habr', 'telegram'].includes(String(payload?.source || 'all').toLowerCase())
      ? String(payload.source).toLowerCase()
      : 'all';
    const page = Number(payload?.page || 0) || 0;

    const allVacancies = await getActiveInternships();

    let filtered = allVacancies;
    let listTitle = 'Актуальные стажировки';

    if (normalizedFilter === 'fintech') {
      filtered = allVacancies.filter((v) => getCompanySegmentBot(v.company || v.companyId) === 'fintech');
      listTitle = 'Финтех-стажировки';
    } else if (normalizedFilter === 'it') {
      filtered = allVacancies.filter((v) => getCompanySegmentBot(v.company || v.companyId) === 'it');
      listTitle = 'Стажировки в IT-компаниях';
    } else if (normalizedFilter !== 'all') {
      const company = findCompanyByQuery(normalizedFilter);
      const dirMatch = resolveDirectionByQuery(normalizedFilter);
      if (company) {
        filtered = allVacancies.filter(
          (v) =>
            (v.companyId || '').toLowerCase() === company.id ||
            (v.company || '').toLowerCase().includes(company.shortName.toLowerCase()) ||
            findCompanyByQuery(v.company)?.id === company.id
        );
        listTitle = `Стажировки в ${company.name}`;
      } else if (dirMatch) {
        filtered = allVacancies.filter(
          (v) => (v.directionId || '').toLowerCase() === dirMatch
        );
        listTitle = `Стажировки: ${DIRECTION_TITLES[dirMatch] || dirMatch}`;
      } else {
        filtered = allVacancies.filter(
          (v) =>
            (v.directionId || '').toLowerCase() === normalizedFilter ||
            (v.subTrackId || '').toLowerCase() === normalizedFilter ||
            (v.title || '').toLowerCase().includes(normalizedFilter) ||
            (v.tags || []).some((t) => t.toLowerCase().includes(normalizedFilter))
        );
        listTitle = `Стажировки по запросу «${normalizedFilter}»`;
      }
    }

    if (normalizedSource !== 'all') {
      filtered = filtered.filter((v) => getVacancySourceCategoryBot(v) === normalizedSource);
      const srcMap = {
        official: 'Официальные сайты',
        hh: 'hh.ru',
        habr: 'Хабр Карьера',
        telegram: 'Telegram-каналы',
      };
      listTitle += ` · ${srcMap[normalizedSource]}`;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / 4));
    const safePage = Math.max(0, Math.min(page, totalPages - 1));
    const replyText = formatVkVacanciesList(filtered, listTitle, 4, safePage);
    const kb = buildVkVacanciesKeyboard(normalizedFilter, normalizedSource, safePage, totalPages);

    const { reply } = await sendVkOrEdit(peerId, replyText, kb, token, payload?.page !== undefined || payload?.filter !== undefined || payload?.source !== undefined ? conversationMessageId : null);
    userMenuState.set(String(peerId), 'vacancies');
    return finish({ ok: true, type: 'vacancies', reply, count: filtered.length });
  }

  let matchedDirId = null;
  if (cmd === 'direction' && payload?.id) {
    matchedDirId = payload.id;
  } else {
    matchedDirId = resolveDirectionByQuery(textClean) || resolveDirectionByQuery(textLower);
  }

  // 3. Direction selection (Frontend, Backend, Mobile, Data Science, QA, DevOps)
  if (matchedDirId) {
    const dirId = matchedDirId;
    const allVacancies = await getActiveInternships();
    const filtered = allVacancies.filter((v) => (v.directionId || '').toLowerCase() === dirId.toLowerCase());

    const replyText = formatVkVacanciesList(
      filtered,
      DIRECTION_TITLES[dirId] || `Направление ${dirId}`,
      5,
      0
    );

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: replyText,
      keyboard: VACANCIES_VK_KEYBOARD,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'vacancies');
    return finish({ ok: true, type: 'direction', directionId: dirId, reply });
  }

  // 4. «Компании» / /companies (grouped by Fintech vs IT)
  if (cmd === 'companies' || textClean === '/companies' || strippedText === 'компании' || strippedText === 'работодатели') {
    const allVacancies = await getActiveInternships();
    const countFor = (compId) =>
      allVacancies.filter(
        (v) =>
          (v.companyId || '').toLowerCase() === compId ||
          findCompanyByQuery(v.company)?.id === compId
      ).length;

    const fintechList = COMPANIES_DATA.filter((c) => getCompanySegmentBot(c.name) === 'fintech');
    const itList = COMPANIES_DATA.filter((c) => getCompanySegmentBot(c.name) !== 'fintech');

    let text = `Компании · ${COMPANIES_DATA.length}\n\n`;
    text += `Финтех:\n`;
    fintechList.forEach((c) => {
      text += `• ${c.name} — ${countFor(c.id)}\n`;
    });
    text += `\nIT-компании:\n`;
    itList.forEach((c) => {
      text += `• ${c.name} — ${countFor(c.id)}\n`;
    });

    text += `\nВыберите компанию ниже:`;

    const { reply } = await sendVkOrEdit(peerId, text, COMPANIES_VK_KEYBOARD, token, conversationMessageId);
    userMenuState.set(String(peerId), 'companies');
    return finish({ ok: true, type: 'companies', reply });
  }

  // 5. Specific company button or /company_<id> command
  if ((cmd === 'company' && payload?.id) || textClean.startsWith('/company_')) {
    const compId = (cmd === 'company' && payload?.id) ? payload.id : textClean.replace('/company_', '');
    const targetCompany = findCompanyByQuery(compId);
    if (targetCompany) {
      return sendVkCompanyDetails(peerId, targetCompany, token, finish);
    }
  }

  // 6. «Роадмапы» / /roadmaps
  if (cmd === 'roadmaps' || textClean === '/roadmaps' || strippedText === 'роадмапы') {
    const text =
      `Роадмапы IT-Старт\n\n` +
      `• Frontend — JS, TS, React, Vue, Angular\n` +
      `• Backend — Python, Go, Java, Node.js, SQL\n` +
      `• Mobile — Android, iOS, Flutter\n` +
      `• Data Science — Python, SQL, ML, LLM\n` +
      `• QA — Тест-дизайн, API, Playwright\n` +
      `• DevOps — Linux, Docker, CI/CD, Kubernetes\n\n` +
      `Интерактивные роадмапы с прогрессом:\n` +
      `VK Mini App: https://vk.com/app${VK_APP_ID}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть в Mini App', app_id: VK_APP_ID }],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Вопросы', payload: { cmd: 'questions' }, color: 'secondary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'roadmaps', reply });
  }

  // 7. «Вопросы» / /questions
  if (cmd === 'questions' || textClean === '/questions' || strippedText === 'вопросы' || strippedText === 'собеседование') {
    const text =
      `Тренажёр собеседований IT-Старт\n\n` +
      `55+ реальных вопросов по Frontend, Backend, Mobile, QA, DevOps и Data Science.\n` +
      `Доступен режим флеш-карточек и симуляция интервью:\n` +
      `https://vk.com/app${VK_APP_ID}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть тренажёр', app_id: VK_APP_ID }],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Роадмапы', payload: { cmd: 'roadmaps' }, color: 'secondary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'questions', reply });
  }

  // 8. «Подписка» / /subscribe
  if (
    cmd === 'subscribe' ||
    textClean === '/subscribe' ||
    strippedText === 'подписка' ||
    strippedText === 'подписаться' ||
    strippedText === 'подписаться на уведомления' ||
    strippedText === 'включить уведомления'
  ) {
    const existingPrefs = await getVkUserPrefs(peerId);
    const hasSavedDirs = vkUserPrefsStore.has(cleanPeerIdStr) && Array.isArray(existingPrefs.directions);
    const sub = await registerVkSubscriber(peerId, {
      first_name: existingPrefs.first_name || 'Пользователь VK',
      directions: hasSavedDirs ? existingPrefs.directions : [...ALL_DIRECTION_IDS],
      is_active: true,
    });
    const activeNames = (sub.directions || []).map((id) => SHORT_DIRECTION_LABELS[id]).filter(Boolean);

    const text =
      `Вы подписались на уведомления ВКонтакте\n\n` +
      `Направления: ${activeNames.length > 0 ? activeNames.join(' · ') : 'все'}\n` +
      `Настроить список треков можно кнопкой ниже.`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [
          { label: 'Настроить', payload: { cmd: 'notifications' }, color: 'positive' },
          { label: 'Выключить', payload: { cmd: 'notify_toggle' }, color: 'secondary' },
        ],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Открыть IT-Старт', app_id: VK_APP_ID },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'subscribed', reply });
  }

  // 9. «Отписаться» / /unsubscribe
  if (
    cmd === 'unsubscribe' ||
    textClean === '/unsubscribe' ||
    strippedText === 'отписаться' ||
    strippedText === 'отписаться от уведомлений' ||
    strippedText === 'отключить уведомления' ||
    strippedText === 'выключить уведомления'
  ) {
    await unregisterVkSubscriber(peerId);

    const text =
      `Вы отписались от уведомлений в VK.\n\n` +
      `Направления сохранены. Включить рассылку обратно можно по команде /notifications.`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [
          { label: 'Включить обратно', payload: { cmd: 'notifications' }, color: 'positive' },
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'unsubscribed', reply });
  }

  // 10. «Мой ID» / /id / /myid
  if (
    cmd === 'id' ||
    textClean === '/id' ||
    textClean === '/myid' ||
    textClean === 'id' ||
    textClean === 'мой id' ||
    textClean === 'peer_id' ||
    textClean === 'айди'
  ) {
    await getVkSubscribers();
    const cleanId = String(peerId).replace(/^vk_/, '');
    const isSubscribed = vkSubscribers.has(cleanId) && vkSubscribers.get(cleanId)?.is_active;
    const text =
      `Ваш идентификатор ВКонтакте (Peer ID): ${cleanId}\n\n` +
      `Уведомления: ${isSubscribed ? 'включены' : 'выключены'}\n` +
      `VK Mini App: https://vk.com/app${VK_APP_ID}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть IT-Старт', app_id: VK_APP_ID }],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: isSubscribed ? 'Отписаться' : 'Подписаться', payload: { cmd: isSubscribed ? 'unsubscribe' : 'subscribe' }, color: isSubscribed ? 'secondary' : 'positive' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'id', peerId, reply });
  }

  // 11. «Сканировать» / /scan / /sync / /parse
  if (
    cmd === 'scan' ||
    textClean === '/scan' ||
    textClean === '/sync' ||
    textClean === '/parse' ||
    textClean === 'сканировать' ||
    textClean === 'скан' ||
    textClean === 'парсинг' ||
    textClean === 'синхронизация' ||
    textClean === 'обновить'
  ) {
    if (token) {
      await callVk(
        'messages.send',
        {
          peer_id: peerId,
          random_id: Math.floor(Math.random() * 2147483647),
          message: `Запуск сканирования ${ALL_TARGET_TG_CHANNELS.length} каналов и ${CAREER_WEBSITES_DATA.length} сайтов...`,
        },
        token
      );
    }

    const res = await scanChannelsAndSyncSupabase(true);

    const reportText =
      `Сканирование источников успешно завершено.\n\n` +
      `Каналов: ${res.channelsChecked} · Сайтов: ${res.websitesChecked}\n` +
      `Активных вакансий: ${res.totalActive} (синхронизировано: ${res.savedCount})\n` +
      `Отправлено пушей: ${res.sentPushes}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть Mini App', app_id: VK_APP_ID }],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Статус', payload: { cmd: 'status' }, color: 'secondary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: reportText,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'scan', result: res, reply });
  }

  // 12. «Статус» / /status / статус / состояние
  if (
    cmd === 'status' ||
    textClean === '/status' ||
    textClean === 'статус' ||
    textClean === 'состояние' ||
    textClean === 'сервер'
  ) {
    await getVkSubscribers();
    const activeSubCount = Array.from(vkSubscribers.values()).filter((s) => s.is_active).length;
    const text =
      `Статус сервиса IT-Старт\n\n` +
      `VK Bot: Онлайн (Bots Long Poll)\n` +
      `Telegram Bot: @IT_start_izh_bot\n` +
      `Источников: ${ALL_TARGET_TG_CHANNELS.length + CAREER_WEBSITES_DATA.length} · Компаний: ${COMPANIES_DATA.length}\n` +
      `Активных подписчиков в VK: ${activeSubCount}\n` +
      `Обновление: ${LAST_SCAN_STATUS.lastScanAt ? new Date(LAST_SCAN_STATUS.lastScanAt).toLocaleTimeString('ru-RU') : 'недавно'}`;

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard: MAIN_VK_KEYBOARD,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'status', reply });
  }

  // 13. «Сайт» / «Открыть сайт» / «WebApp» / /site
  if (
    cmd === 'site' ||
    textClean === 'сайт' ||
    textClean === 'веб' ||
    textClean === 'webapp' ||
    textClean === 'приложение' ||
    textClean === '/site' ||
    textClean === '/web' ||
    textClean === '/app' ||
    textClean.includes('открыть сайт') ||
    textClean.includes('открыть it-старт')
  ) {
    const text =
      `IT-Старт\n\n` +
      `Веб-сайт: ${PUBLIC_WEB_URL}\n` +
      `VK Mini App: https://vk.com/app${VK_APP_ID}\n` +
      `Telegram-бот: @IT_start_izh_bot`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [
          { label: 'Открыть Mini App', app_id: Number(VK_APP_ID) },
          { label: 'Веб-сайт', link: PUBLIC_WEB_URL },
        ],
        [
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
          { label: 'Компании', payload: { cmd: 'companies' }, color: 'secondary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'site', reply });
  }

  // 14. «ВКонтакте» / /vk
  if (
    cmd === 'vk' ||
    textClean === '/vk'
  ) {
    const text =
      `IT-Старт во ВКонтакте\n\n` +
      `VK Mini App: vk.com/app${VK_APP_ID}\n` +
      `Сообщество: ${VK_COMMUNITY_URL}\n` +
      `Сайт: ${PUBLIC_WEB_URL}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть VK Mini App', app_id: VK_APP_ID }],
        [
          { label: 'Вакансии VK', payload: { cmd: 'company', id: 'vk' }, color: 'primary' },
          { label: 'Сайт', link: PUBLIC_WEB_URL },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'vk', reply });
  }

  // 15. «Телеграм» / /tg / /telegram
  if (
    cmd === 'tg' ||
    textClean === '/tg' ||
    textClean === '/telegram' ||
    textClean === 'тг' ||
    textClean === 'телеграм' ||
    textClean === 'telegram'
  ) {
    const text =
      `IT-Старт в Telegram · @IT_start_izh_bot\n\n` +
      `Бот TG: https://t.me/IT_start_izh_bot\n` +
      `Сайт: ${PUBLIC_WEB_URL}`;

    const keyboard = createVkKeyboard({
      inline: true,
      buttons: [
        [{ label: 'Открыть в Telegram', link: 'https://t.me/IT_start_izh_bot' }],
        [
          { label: 'Открыть Mini App', app_id: VK_APP_ID },
          { label: 'Стажировки', payload: { cmd: 'vacancies' }, color: 'primary' },
        ],
      ],
    });

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'tg', reply });
  }

  // 16. «Помощь» / /help
  if (cmd === 'help' || textClean === '/help' || strippedText === 'помощь' || strippedText === 'справка' || strippedText === 'команды') {
    const text =
      `Команды IT-Старт\n\n` +
      `/vacancies — стажировки и фильтры\n` +
      `/companies — компании\n` +
      `/deadlines — мои дедлайны и напоминания\n` +
      `/notifications — настройка уведомлений\n` +
      `/roadmaps — роадмапы · /questions — вопросы\n` +
      `/site — веб-платформа · /id — ваш ID\n\n` +
      `Также можно написать название компании или трека: например, «яндекс» или «frontend».`;

    const reply = {
      peer_id: peerId,
      random_id: Math.floor(Math.random() * 2147483647),
      message: text,
      keyboard: MAIN_VK_KEYBOARD,
    };

    if (token) {
      await callVk('messages.send', reply, token);
    }
    userMenuState.set(String(peerId), 'main');
    return finish({ ok: true, type: 'help', reply });
  }



  // 17. Direct company name lookup («директум», «контур», «т1», «яндекс», etc.)
  const matchedCompany = findCompanyByQuery(textClean) || findCompanyByQuery(textLower);
  if (matchedCompany) {
    return sendVkCompanyDetails(peerId, matchedCompany, token, finish);
  }

  // Default Fallback
  const defaultText =
    `Я пока не знаю такую команду: «${textRaw.slice(0, 30)}» 🤔\n\n` +
    `Отправьте «Стажировки» для списка вакансий, «Компании» для обзора работодателей или «Начать» для перехода в главное меню.`;

  const reply = {
    peer_id: peerId,
    random_id: Math.floor(Math.random() * 2147483647),
    message: defaultText,
    keyboard: MAIN_VK_KEYBOARD,
  };

  if (token) {
    await callVk('messages.send', reply, token);
  }
  userMenuState.set(String(peerId), 'main');
  return finish({ ok: true, type: 'unknown', reply });
}

/**
 * Return current runtime status of VK Bot
 */
export function getVkBotStatus() {
  const activeSubs = Array.from(vkSubscribers.values()).filter((s) => s.is_active).length;
  const tokenToUse =
    VK_BOT_TOKEN ||
    process.env.VK_BOT_TOKEN ||
    process.env.VK_GROUP_TOKEN ||
    '';

  return {
    bot: 'IT-Старт VK Бот',
    apiBase: VK_API_BASE,
    version: VK_API_VERSION,
    status: isPollingActive ? 'active' : tokenToUse ? 'configured' : 'fallback',
    mode: tokenToUse ? 'live' : 'fallback',
    tokenConfigured: Boolean(tokenToUse),
    uptime: process.uptime(),
    subscribersCount: activeSubs,
    commandsCount: 12,
    channelsCount: ALL_TARGET_TG_CHANNELS.length,
    websitesCount: CAREER_WEBSITES_DATA.length,
    companiesCount: COMPANIES_DATA.length,
    lastScanAt: LAST_SCAN_STATUS.lastScanAt,
    sentPushesVk: LAST_SCAN_STATUS.sentPushesVk || 0,
    renderUrl: RENDER_URL,
    groupId: VK_GROUP_ID,
    communityUrl: VK_COMMUNITY_URL,
    lastActive: new Date().toISOString(),
  };
}

let isPollingActive = false;
let pollingAbortController = null;

/**
 * Start the VK Bot (Long Poll or Fallback mode)
 */
export async function startVkBot(token = VK_BOT_TOKEN, options = {}) {
  const tokenToUse = token !== undefined ? token : VK_BOT_TOKEN;

  if (!tokenToUse) {
    console.log('='.repeat(70));
    console.log('⚡ IT-Старт VKontakte Bot Runner');
    console.log('='.repeat(70));
    console.log('⚠️  Внимание: VK_BOT_TOKEN не указан!');
    console.log('Бот запущен в безопасном демонстрационном режиме (Fallback / Mock Mode).');
    console.log('Команды и обработка сообщений доступны через функции тестирования.');
    console.log('Чтобы подключить бота к реальной группе ВКонтакте:');
    console.log('  1. Зайдите в Управление сообществом VK -> Работа с API.');
    console.log('  2. Нажмите «Создать ключ доступа» с правами «Сообщения сообщества».');
    console.log('  3. Укажите VK_BOT_TOKEN в Koyeb (Environment Variables) или .env для локального запуска.');
    console.log('='.repeat(70));
    isPollingActive = false;
    return {
      running: true,
      mode: 'fallback',
      message: 'VK Bot running in fallback mock mode without network token',
    };
  }

  isPollingActive = true;
  pollingAbortController = new AbortController();

  console.log(`🚀 Запуск VK-бота IT-Старт в режиме Bots Long Poll...`);

  // Detect Group ID
  let rawGroupId = options.groupId || VK_GROUP_ID;
  let groupId = rawGroupId ? String(rawGroupId).replace(/[^0-9]/g, '') : '';
  if (!groupId) {
    try {
      const gRes = await callVk('groups.getById', rawGroupId ? { group_id: rawGroupId } : {}, tokenToUse);
      if (gRes.ok && gRes.result) {
        const groups = gRes.result.groups || gRes.result;
        if (Array.isArray(groups) && groups.length > 0) {
          groupId = String(groups[0].id);
          console.log(`[VK Bot] Сообщество определено: ID ${groupId} («${groups[0].name}»)`);
        }
      }
    } catch (e) {
      console.warn('[VK Bot] Не удалось автоматически получить group_id:', e.message);
    }
  }

  if (!groupId) {
    console.warn('[VK Bot] Предупреждение: group_id не определен. Укажите VK_GROUP_ID в env.');
    return { running: true, mode: 'configured_waiting_group_id' };
  }

  // Background long polling loop
  (async () => {
    let server = '';
    let key = '';
    let ts = '';

    const getLongPollServer = async () => {
      // Ensure Bots Long Poll settings are activated with all messaging events
      await callVk(
        'groups.setLongPollSettings',
        {
          group_id: groupId,
          enabled: 1,
          message_new: 1,
          message_event: 1,
          message_reply: 1,
          message_allow: 1,
          message_deny: 1,
          message_edit: 1,
          api_version: '5.199',
        },
        tokenToUse
      ).catch(() => {});

      let res = await callVk('groups.getLongPollServer', { group_id: groupId }, tokenToUse);
      if (res.ok && res.result) {
        server = res.result.server;
        key = res.result.key;
        ts = res.result.ts;
        console.log(`[VK Bot] Сервер Bots Long Poll подключен (${server}), ожидание сообщений...`);
        return true;
      }
      if (!res.ok) {
        const errMsg = String(res.error?.error_msg || res.error || '');
        console.warn('[VK Bot] Не удалось получить сервер Long Poll:', errMsg || JSON.stringify(res.error));
      }
      return false;
    };

    let serverReady = await getLongPollServer();

    // Automatically discover any existing dialogues with users from VK API
    await syncSubscribersFromVkConversations(tokenToUse).catch((err) => {
      console.warn('[VK Bot] Ошибка синхронизации диалогов при старте:', err.message);
    });

    while (isPollingActive) {
      if (!serverReady) {
        await new Promise((r) => setTimeout(r, 5000));
        serverReady = await getLongPollServer();
        continue;
      }

      try {
        const host = server.startsWith('http://') || server.startsWith('https://') ? server : `https://${server}`;
        const pollUrl = `${host}?act=a_check&key=${key}&ts=${ts}&wait=25`;
        const res = await fetch(pollUrl, { signal: pollingAbortController?.signal });
        const data = await res.json();

        if (data.failed === 1) {
          ts = data.ts;
        } else if (data.failed === 2 || data.failed === 3 || data.failed === 4) {
          serverReady = await getLongPollServer();
        } else if (data.ts) {
          ts = data.ts;
          if (Array.isArray(data.updates)) {
            for (const upd of data.updates) {
              if (upd.type === 'message_new' || upd.type === 'message_event') {
                const rawObj = upd.object?.message || upd.object || upd;
                const msg =
                  upd.type === 'message_event'
                    ? {
                        ...rawObj,
                        _isMessageEvent: true,
                        conversation_message_id:
                          upd.object?.conversation_message_id || rawObj?.conversation_message_id || null,
                        event_id: upd.object?.event_id || rawObj?.event_id,
                        user_id: upd.object?.user_id || rawObj?.user_id,
                        peer_id: upd.object?.peer_id || rawObj?.peer_id || upd.object?.user_id,
                      }
                    : rawObj;
                if (msg) {
                  await handleVkMessage(msg, tokenToUse);
                }
              } else if (upd.type === 'message_allow') {
                const userId = upd.object?.user_id;
                if (userId) {
                  console.log(`[VK Bot] 🔔 Пользователь ${userId} разрешил сообщения сообщества`);
                  await registerVkSubscriber(userId, { first_name: 'Пользователь VK' });
                  await sendVkNotification(
                    userId,
                    `Уведомления IT-Старт включены.\n\n` +
                    `Теперь вы будете получать свежие стажировки и Junior-вакансии. Настроить направления можно командой /notifications.`,
                    {},
                    tokenToUse
                  );
                }
              } else if (upd.type === 'message_deny') {
                const userId = upd.object?.user_id;
                if (userId) {
                  console.log(`[VK Bot] 🔕 Пользователь ${userId} запретил сообщения сообщества`);
                  await unregisterVkSubscriber(userId);
                }
              }
            }
          }
        }
      } catch (err) {
        if (!isPollingActive) break;
        console.warn('[VK Long Poll] Ошибка сети (переподключение через 4с):', err.message);
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  })().catch((err) => console.error('[VK Bot Worker Error]', err));

  return { running: true, mode: 'live', groupId };
}

/**
 * Stop VK Bot polling loop
 */
export function stopVkBot() {
  isPollingActive = false;
  if (pollingAbortController) {
    try {
      pollingAbortController.abort();
    } catch {}
  }
}

// Auto-start and HTTP health check server when executed directly from CLI: node bot/vk_bot.mjs
if (process.env.NODE_ENV !== 'test') {
  const isDirect =
    process.argv[1] &&
    (process.argv[1].endsWith('vk_bot.mjs') || process.argv[1].endsWith('vk_bot.js'));

  if (isDirect) {
    startVkBot().catch((e) => console.error('[VK Bot Startup Fatal]', e));

    // HTTP Health Check server for Render.com Web Service
    const VK_PORT = process.env.PORT || 3001;
    const httpServer = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/health' || urlPath === '/status' || urlPath === '/vk/status') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(getVkBotStatus()));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('IT-Старт VK Bot работает 24/7! (Koyeb & Cloud Health Check OK)\n');
    });

    httpServer.listen(VK_PORT, () => {
      console.log(`🌐 HTTP Health Check сервер VK-бота запущен на порту ${VK_PORT}`);
    }).on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.warn(`[VK HTTP] Порт ${VK_PORT} уже используется, бот продолжает работу.`);
      } else {
        console.warn('[VK HTTP Server Warning]', err.message);
      }
    });

    process.on('SIGINT', () => {
      console.log('\nОстановка VK-бота...');
      stopVkBot();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      stopVkBot();
      process.exit(0);
    });
  }
}
