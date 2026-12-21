/**
 * IT-Старт — Официальный автономный Telegram-бот (@IT_start_izh_bot)
 *
 * Серверный процесс Node.js для Render.com / локального запуска:
 * - Автоматический трекинг и парсинг вакансий по целевым компаниям и каналам
 * - Интеграция с базой данных Supabase (запись вакансий, синхронизация подписок)
 * - Персональные пуш-уведомления пользователям по совпадению направлений и компаний
 * - Команды бота: /start, /vacancies, /companies, /scan, /roadmaps, /help
 * - Фильтрация вакансий по компаниям: Т1, Контур, Т-Банк, Directum, Яндекс, Ozon, Сбер, Авито, VK
 * - Health Check HTTP сервер для бесплатного Web Service на Render.com (порт 3000)
 *
 * Запуск:
 *   npm run bot
 * или:
 *   TELEGRAM_BOT_TOKEN="ВАШ_ТОКЕН" node bot/bot.mjs
 */

import http from 'node:http';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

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

// Prefer IPv4 to avoid IPv6 connect timeouts on public Telegram web gateways
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

const rawCliToken = process.argv.slice(2).find((arg) => typeof arg === 'string' && !arg.startsWith('-')) || '';
export const BOT_TOKEN = (
  process.env.TELEGRAM_BOT_TOKEN ||
  process.env.TG_BOT_TOKEN ||
  process.env.BOT_TOKEN ||
  rawCliToken
).trim().replace(/^['"]|['"]$/g, '');
const GITHUB_PAGES_URL = 'https://oioiqp.github.io/it-start/';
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
export const WEBAPP_URL = process.env.WEBAPP_URL || PUBLIC_WEB_URL;
const BOT_USERNAME = 'IT_start_izh_bot';
export const PORT = process.env.PORT ? (Number(process.env.PORT) || 8000) : 8000;
export let isRunning = true;
export function stopBot() {
  isRunning = false;
}
const __botFilename = fileURLToPath(import.meta.url);
const __botDirname = path.dirname(__botFilename);
export const DIST_DIR = path.resolve(__botDirname, '..', 'dist');

// Supabase configuration
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://pmgsymacvhzsixbpndsn.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBtZ3N5bWFjdmh6c2l4YnBuZHNuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNDA1OTEsImV4cCI6MjEwNzYxNjU5MX0.J3LSRV4pYTogH52y1maMV8NZ1J9s72WU2ydtyQhWWr4';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

// Database of target companies with search aliases and public channels
export const COMPANIES_DATA = [
  {
    id: 't1',
    name: 'Холдинг Т1',
    shortName: 'Т1',
    channel: '@t1career',
    channelUrl: 'https://t.me/t1career',
    aliases: ['т1', 't1', 'холдинг т1', 'открытая школа', 'открытая школа т1', 't1 holding', 't1-holding'],
    description: 'Один из лидеров российского IT-рынка. Программа «Открытая школа Т1» — оплачиваемое обучение и стажировка по Java, DevOps, QA и Cloud с переходом в штат.',
    stack: 'Java, Spring Boot, DevOps, CI/CD, QA Auto, Cloud',
  },
  {
    id: 'kontur',
    name: 'СКБ Контур',
    shortName: 'Контур',
    channel: '@KonturTech',
    channelUrl: 'https://t.me/KonturTech',
    aliases: ['контур', 'kontur', 'скб контур', 'контур.старт', 'контур старт', 'kontur_career'],
    description: 'Разработчик экосистемы сервисов для бизнеса (Диадок, Экстерн, Фокус). Программа «Контур.Старт» для студентов и начинающих разработчиков с персональным наставником.',
    stack: 'React, TypeScript, C#, Python, Go, Manual & Auto QA',
  },
  {
    id: 'tbank',
    name: 'Т-Банк',
    shortName: 'Т-Банк',
    channel: '@tbank_team',
    channelUrl: 'https://t.me/tbank_team',
    aliases: ['тбанк', 'т-банк', 'tbank', 'тинькофф', 'tinkoff', 't-bank', 'т банк', 'tbank_start'],
    description: 'Ведущий финансово-технологический гигант. Финтех-стажировки по разработке интерфейсов, высоконагруженного бэкенда, SRE-инфраструктуры и машинного обучения.',
    stack: 'React, TypeScript, Python, Golang, Kubernetes, SRE, ML',
  },
  {
    id: 'directum',
    name: 'Directum',
    shortName: 'Directum',
    channel: '@Life_in_Directum',
    channelUrl: 'https://t.me/Life_in_Directum',
    aliases: ['директум', 'директрум', 'directum', 'directum rx', 'директум рх', 'directum_careers', 'ижевск'],
    description: 'Ведущий российский вендор интеллектуальных систем управления цифровыми процессами и документами (Directum RX), штаб-квартира в Ижевске. Сильная инженерная школа.',
    stack: 'C#, .NET, TypeScript, React, QA, Web API, AI, Ижевск',
  },
  {
    id: 'yandex',
    name: 'Яндекс',
    shortName: 'Яндекс',
    channel: '@yandex_intern',
    channelUrl: 'https://t.me/yandex_intern',
    aliases: ['яндекс', 'yandex', 'яша', 'young con', 'yandex_intern'],
    description: 'Технологическая компания (Поиск, Go, Маркет, AI). Программы стажировок Young Con круглый год с релокацией или удаленкой.',
    stack: 'Python, Go, C++, React, iOS/Android, Machine Learning',
  },
  {
    id: 'ozon',
    name: 'Ozon Tech',
    shortName: 'Ozon Tech',
    channel: '@ozon_tech_career',
    channelUrl: 'https://t.me/ozon_tech_career',
    aliases: ['ozon', 'озон', 'ozon tech', 'озон тех', 'ozon camp', 'ozon_tech_career'],
    description: 'Электронная коммерция и логистика. Стажировки Ozon Camp с глубоким погружением в микросервисы на Go и масштабируемые системы.',
    stack: 'Golang, gRPC, PostgreSQL, Kafka, Android, QA',
  },
  {
    id: 'sber',
    name: 'Сбер (Sber AI)',
    shortName: 'Сбер',
    channel: '@sber_careers',
    channelUrl: 'https://t.me/sber_careers',
    aliases: ['сбер', 'sber', 'сбербанк', 'sberseasons', 'sber ai', 'sber_careers'],
    description: 'Крупнейшая банковская и AI-экосистема России. Программа SberSeasons: исследования LLM, Data Science, разработка мобильных и серверных систем.',
    stack: 'Python, PyTorch, Data Science, Java, Mobile, DevOps',
  },
  {
    id: 'avito',
    name: 'Avito Tech',
    shortName: 'Авито',
    channel: '@avito_tech',
    channelUrl: 'https://t.me/avito_tech',
    aliases: ['авито', 'avito', 'avito tech', 'авито тех', 'avito_tech'],
    description: 'Суперапп объявлений с десятками миллионов пользователей. Стажировки в Platform Engineering, Mobile и высоконагруженном Backend.',
    stack: 'Android (Kotlin), iOS (Swift), Golang, Kubernetes, DevOps',
  },
  {
    id: 'vk',
    name: 'VK (ВКонтакте)',
    shortName: 'VK',
    channel: '@vk_team',
    channelUrl: 'https://t.me/vk_team',
    aliases: ['vk', 'вк', 'вконтакте', 'vk team', 'vk_team'],
    description: 'Социальные сервисы, музыка, видео и игры. Оплачиваемые стажировки для студентов с менторством экспертов.',
    stack: 'Node.js, Python, QA Automation, React, C++',
  },
];

/**
 * Fuzzy / synonym matcher for company detection
 */
export function findCompanyByQuery(query) {
  if (!query) return null;
  const q = String(query).trim().toLowerCase();
  if (!q) return null;

  // 1. Exact matches by id, shortName, channel, name
  for (const c of COMPANIES_DATA) {
    if (c.id === q) return c;
    if (c.shortName.toLowerCase() === q) return c;
    if (c.name.toLowerCase() === q) return c;
    if (c.channel.toLowerCase().replace('@', '') === q.replace('@', '')) return c;
    if (Array.isArray(c.aliases) && c.aliases.includes(q)) return c;
  }

  // 2. Tokenized word boundary or inclusion match
  for (const c of COMPANIES_DATA) {
    if (q.includes(c.shortName.toLowerCase())) return c;
    if (q.length >= 4 && c.name.toLowerCase().includes(q)) return c;
    if (Array.isArray(c.aliases)) {
      for (const alias of c.aliases) {
        if (q.includes(alias)) return c;
        if (q.length >= 4 && alias.includes(q)) return c;
      }
    }
  }

  return null;
}

// Direction aliases dictionary for Russian & English commands
export const DIRECTION_ALIASES = {
  frontend: ['frontend', 'фронтенд', 'фронт', '/frontend', 'react', 'vue', 'angular', 'веб-разработка', 'вебразработка'],
  backend: ['backend', 'бэкенд', 'бек', 'бэк', '/backend', 'python', 'java', 'go', 'golang', 'node', 'nodejs'],
  mobile: ['mobile', 'мобилка', 'мобильная', 'android', 'ios', 'flutter', '/mobile', 'мобайл', 'андроид', 'айос'],
  data_science: ['data_science', 'datascience', 'data science', 'ds', 'ml', 'дата сайнс', 'машинное обучение', '/data_science', 'дс', 'мл'],
  qa: ['qa', 'тестирование', 'тестировщик', 'кьюа', 'тест', '/qa', 'автотесты', 'manual qa'],
  devops: ['devops', 'девопс', 'инфраструктура', 'sre', 'docker', 'кубер', '/devops', 'докер', 'kubernetes'],
};

export const DIRECTION_TITLES = {
  frontend: 'Frontend-разработка (React / Vue / Angular)',
  backend: 'Backend-разработка (Python / Go / Java / Node.js)',
  mobile: 'Mobile-разработка (Android / iOS / Flutter)',
  data_science: 'Data Science & ML / AI',
  qa: 'QA Тестирование (Auto & Manual)',
  devops: 'DevOps & Инфраструктура',
};

export const DIRECTION_SUBTRACK_MAP = {
  frontend: ['react', 'angular', 'vue'],
  backend: ['python', 'golang', 'java', 'nodejs'],
  mobile: ['android', 'ios', 'flutter'],
  data_science: ['ml', 'analytics'],
  qa: ['manual_qa', 'auto_qa'],
  devops: ['cicd_docker', 'k8s_iac'],
};

export const ALL_DIRECTION_IDS = Object.keys(DIRECTION_SUBTRACK_MAP);

export const SHORT_DIRECTION_LABELS = {
  frontend: 'Frontend',
  backend: 'Backend',
  mobile: 'Mobile',
  data_science: 'DS / ML',
  qa: 'QA',
  devops: 'DevOps',
};

export function getCompanySegmentBot(companyName = '') {
  const c = String(companyName || '').toLowerCase();
  const key = getCompanyKey(c);
  if (key === 'tbank' || key === 'sber') return 'fintech';
  if (
    c.includes('альфа-банк') ||
    c.includes('альфа банк') ||
    c.includes('alfabank') ||
    c.includes('втб') ||
    c.includes('vtb') ||
    c.includes('модульбанк') ||
    c.includes('modulbank') ||
    c.includes('совкомбанк') ||
    c.includes('райффайзен') ||
    c.includes('газпромбанк') ||
    c.includes('финтех') ||
    /\bбанк\b/i.test(c)
  ) {
    return 'fintech';
  }
  return 'it';
}

export function getVacancySourceCategoryBot(item) {
  if (!item) return 'official';
  const url = String(item.applyUrl || item.url || item.source_url || '').toLowerCase();
  if (item.sourceType === 'telegram' || item.source_type === 'telegram' || url.includes('t.me/')) {
    return 'telegram';
  }
  if (url.includes('hh.ru/')) return 'hh';
  if (url.includes('career.habr.com')) return 'habr';
  return 'official';
}

export function resolveDirectionByQuery(query = '') {
  const clean = String(query).toLowerCase().trim();
  if (!clean) return null;
  for (const [dirKey, aliases] of Object.entries(DIRECTION_ALIASES)) {
    if (dirKey === clean || aliases.includes(clean)) {
      return dirKey;
    }
  }
  return null;
}

// Curated tracking database covering target employers (using standard unified IDs)
export const ALL_INTERNSHIPS = [
  {
    "id": "int-1",
    "companyId": "tbank",
    "company": "Т-Банк (Тинькофф)",
    "title": "Стажёр Frontend-разработчик (React)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@tbank_team",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://education.tbank.ru/start/frontend/",
    "applyUrl": "https://education.tbank.ru/start/frontend/",
    "sourceChannel": "@tbank_team",
    "description": "Ищем начинающего фронтенд-разработчика в команду Финтех-сервисов. Вы будете создавать современные пользовательские интерфейсы для миллионов клиентов экосистемы.",
    "tags": [
      "React",
      "TypeScript",
      "Redux Toolkit",
      "Tailwind",
      "Next.js"
    ]
  },
  {
    "id": "int-2",
    "companyId": "yandex",
    "company": "Яндекс",
    "title": "Стажёр Backend-разработчик (Python)",
    "salary": "от 70 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Екатеринбург / Удаленно",
    "channel": "@yandex_intern",
    "directionId": "backend",
    "subTrackId": "python",
    "url": "https://yandex.ru/yaintern/backend/",
    "applyUrl": "https://yandex.ru/yaintern/backend/",
    "sourceChannel": "@yandex_intern",
    "description": "Стажировка в сервисах Яндекс Маркета или Поиска. Реальные задачи масштабирования высоконагруженных микросервисов с менторской поддержкой.",
    "tags": [
      "Python 3.12",
      "FastAPI",
      "PostgreSQL",
      "asyncio",
      "Docker"
    ]
  },
  {
    "id": "int-3",
    "companyId": "ozon",
    "company": "Ozon Tech",
    "title": "Junior / Intern Golang Developer",
    "salary": "от 75 000 до 100 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Иннополис / Удаленно",
    "channel": "@ozon_tech_career",
    "directionId": "backend",
    "subTrackId": "golang",
    "url": "https://job.ozon.ru/it/camp/golang/",
    "applyUrl": "https://job.ozon.ru/it/camp/golang/",
    "sourceChannel": "@ozon_tech_career",
    "description": "Команда логистики Ozon ищет стажёра на Go. Мы обрабатываем миллионы заказов в сутки, используя современный стек микросервисов на Go и gRPC.",
    "tags": [
      "Go",
      "gRPC",
      "PostgreSQL",
      "Kafka",
      "Docker"
    ]
  },
  {
    "id": "int-4",
    "companyId": "sber",
    "company": "Сбер (Sber AI)",
    "title": "Стажёр Data Scientist / Machine Learning",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Гибрид",
    "location": "Москва (Кутузовский проспект)",
    "channel": "@sber_careers",
    "directionId": "data_science",
    "subTrackId": "ml",
    "url": "https://sbergraduate.ru/sberseasons-moscow/ml/",
    "applyUrl": "https://sbergraduate.ru/sberseasons-moscow/ml/",
    "sourceChannel": "@sber_careers",
    "description": "Исследования и внедрение ML-моделей в продукты экосистемы Сбера. Работа с передовыми генеративными сетями и табличными данными.",
    "tags": [
      "Python",
      "PyTorch",
      "CatBoost",
      "NLP",
      "SQL"
    ]
  },
  {
    "id": "int-5",
    "companyId": "avito",
    "company": "Avito Tech",
    "title": "Стажёр Android-разработчик (Kotlin)",
    "salary": "от 60 000 до 80 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Санкт-Петербург / Самара",
    "channel": "@avito_tech",
    "directionId": "mobile",
    "subTrackId": "android",
    "url": "https://start.avito.ru/tech",
    "applyUrl": "https://start.avito.ru/tech",
    "sourceChannel": "@avito_tech",
    "description": "Разработка фичей для мобильного приложения Авито с десятками миллионов пользователей. Чистая архитектура, дизайн-система и лучшие инженерные практики.",
    "tags": [
      "Kotlin",
      "Jetpack Compose",
      "Coroutines",
      "Room",
      "Clean Arch"
    ]
  },
  {
    "id": "int-6",
    "companyId": "vk",
    "company": "VK (ВКонтакте)",
    "title": "Junior QA Automation Engineer (Python)",
    "salary": "от 55 000 до 75 000 ₽",
    "format": "Удаленно",
    "location": "Санкт-Петербург / Москва / Удаленно",
    "channel": "@vk_team",
    "directionId": "qa",
    "subTrackId": "auto_qa",
    "url": "https://internship.vk.company/vacancy",
    "applyUrl": "https://internship.vk.company/vacancy",
    "sourceChannel": "@vk_team",
    "description": "Автоматизация тестирования сервисов сообществ и видео в VK. Вы будете создавать надежные автотесты для веба и REST API.",
    "tags": [
      "Python",
      "Pytest",
      "Playwright",
      "Postman",
      "GitLab CI"
    ]
  },
  {
    "id": "int-7",
    "companyId": "sber",
    "company": "Сбер (SberSeasons)",
    "title": "Junior DevOps / SRE Engineer (SberSeasons)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Удаленно",
    "channel": "@sber_careers",
    "directionId": "devops",
    "subTrackId": "cicd_docker",
    "url": "https://sbergraduate.ru/sberseasons-moscow/devops/",
    "applyUrl": "https://sbergraduate.ru/sberseasons-moscow/devops/",
    "sourceChannel": "@sber_careers",
    "description": "Автоматизация сборки и развертывания облачных сервисов Сбера в программе SberSeasons. Практика на реальной высоконагруженной инфраструктуре с персональным ментором.",
    "tags": [
      "Linux",
      "Docker",
      "CI/CD",
      "Kubernetes",
      "SberSeasons"
    ]
  },
  {
    "id": "int-8",
    "companyId": "sber",
    "company": "Сбер (SberSeasons)",
    "title": "Стажёр Java Backend-разработчик (SberSeasons)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@sber_careers",
    "directionId": "backend",
    "subTrackId": "java",
    "url": "https://sbergraduate.ru/sberseasons-moscow/java/",
    "applyUrl": "https://sbergraduate.ru/sberseasons-moscow/java/",
    "sourceChannel": "@sber_careers",
    "description": "Разработка микросервисов процессинга и цифровой платформы Сбера в рамках стажировки SberSeasons. Обучение под крылом Senior-инженеров.",
    "tags": [
      "Java 21",
      "Spring Boot",
      "PostgreSQL",
      "Kafka",
      "SberSeasons"
    ]
  },
  {
    "id": "int-9",
    "companyId": "kontur",
    "company": "СКБ Контур",
    "title": "Junior Frontend-разработчик (Angular / TS)",
    "salary": "от 60 000 до 80 000 ₽",
    "format": "Удаленно",
    "location": "Екатеринбург / Удаленно",
    "channel": "@KonturTech",
    "directionId": "frontend",
    "subTrackId": "angular",
    "url": "https://kontur.ru/education/internship",
    "applyUrl": "https://kontur.ru/education/internship",
    "sourceChannel": "@KonturTech",
    "description": "Разработка веб-сервисов электронного документооборота и бухгалтерии Контура, которыми пользуются миллионы предпринимателей.",
    "tags": [
      "Angular 18",
      "TypeScript",
      "RxJS",
      "HTML/SCSS",
      "Jest"
    ]
  },
  {
    "id": "int-10",
    "companyId": "tbank",
    "company": "Т-Банк (Тинькофф)",
    "title": "Стажёр Data Analyst / Продуктовый аналитик",
    "salary": "от 60 000 до 80 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@tbank_team",
    "directionId": "data_science",
    "subTrackId": "analytics",
    "url": "https://education.tbank.ru/start/analyst/",
    "applyUrl": "https://education.tbank.ru/start/analyst/",
    "sourceChannel": "@tbank_team",
    "description": "Анализ пользовательских сценариев в мобильном банке, поиск точек роста конверсий и проведение честных A/B-экспериментов.",
    "tags": [
      "SQL",
      "Python",
      "A/B тесты",
      "DataLens",
      "Tableau"
    ]
  },
  {
    "id": "int-11",
    "companyId": "yandex",
    "company": "Яндекс (Яндекс Go)",
    "title": "Стажёр iOS-разработчик (Swift / SwiftUI)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Гибрид",
    "location": "Москва (ул. Льва Толстого)",
    "channel": "@yandex_intern",
    "directionId": "mobile",
    "subTrackId": "ios",
    "url": "https://yandex.ru/yaintern/mobile/",
    "applyUrl": "https://yandex.ru/yaintern/mobile/",
    "sourceChannel": "@yandex_intern",
    "description": "Разработка супераппа Яндекс Go (Такси, Доставка, Самокаты). Работа с плавной анимацией карты, высокими требованиями к отзывчивости UI.",
    "tags": [
      "Swift 6",
      "SwiftUI",
      "UIKit",
      "Combine",
      "ARC"
    ]
  },
  {
    "id": "int-12",
    "companyId": "ozon",
    "company": "Ozon Tech",
    "title": "Стажёр Flutter-разработчик",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@ozon_tech_career",
    "directionId": "mobile",
    "subTrackId": "flutter",
    "url": "https://job.ozon.ru/it/camp/mobile/",
    "applyUrl": "https://job.ozon.ru/it/camp/mobile/",
    "sourceChannel": "@ozon_tech_career",
    "description": "Разработка кроссплатформенных приложений для продавцов Ozon Seller и операторов ПВЗ на Flutter.",
    "tags": [
      "Flutter",
      "Dart",
      "BLoC",
      "REST API",
      "Clean Architecture"
    ]
  },
  {
    "id": "int-13",
    "companyId": "sber",
    "company": "Сбер (Сбербанк)",
    "title": "Junior Manual QA Engineer",
    "salary": "от 50 000 до 70 000 ₽",
    "format": "Офис",
    "location": "Москва / Самара / Новосибирск",
    "channel": "@sber_careers",
    "directionId": "qa",
    "subTrackId": "manual_qa",
    "url": "https://sbergraduate.ru/sberseasons-moscow/qa/",
    "applyUrl": "https://sbergraduate.ru/sberseasons-moscow/qa/",
    "sourceChannel": "@sber_careers",
    "description": "Ручное тестирование веб-версии и мобильного банка СберБизнес. Анализ документации, поиск уязвимостей в бизнес-логике и составление баг-репортов.",
    "tags": [
      "Тест-дизайн",
      "Postman",
      "Charles Proxy",
      "SQL",
      "Jira"
    ]
  },
  {
    "id": "int-14",
    "companyId": "vk",
    "company": "VK (ВКонтакте Музыка)",
    "title": "Junior Node.js / NestJS Backend Developer",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Санкт-Петербург (Зингер) / Удаленно",
    "channel": "@vk_team",
    "directionId": "backend",
    "subTrackId": "nodejs",
    "url": "https://internship.vk.company/vacancy",
    "applyUrl": "https://internship.vk.company/vacancy",
    "sourceChannel": "@vk_team",
    "description": "Разработка микросервисов стриминга и каталога музыки. Асинхронные очереди, кэширование метаданных треков и плейлистов.",
    "tags": [
      "Node.js",
      "NestJS",
      "TypeScript",
      "PostgreSQL",
      "Redis"
    ]
  },
  {
    "id": "int-15",
    "companyId": "avito",
    "company": "Avito Tech",
    "title": "Стажёр Kubernetes & Cloud Platform",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Москва (Лесная)",
    "channel": "@avito_tech",
    "directionId": "devops",
    "subTrackId": "k8s_iac",
    "url": "https://start.avito.ru/tech",
    "applyUrl": "https://start.avito.ru/tech",
    "sourceChannel": "@avito_tech",
    "description": "Команда Core Platform в Авито. Мы развиваем внутреннюю платформу разработки на базе K8s, обслуживающую сотни микросервисов.",
    "tags": [
      "Kubernetes",
      "Terraform",
      "Prometheus",
      "Helm",
      "Golang"
    ]
  },
  {
    "id": "int-16",
    "companyId": "tbank",
    "company": "Т-Банк (Тинькофф)",
    "title": "Junior Frontend-разработчик (Vue.js 3)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@tbank_team",
    "directionId": "frontend",
    "subTrackId": "vue",
    "url": "https://education.tbank.ru/start/frontend/",
    "applyUrl": "https://education.tbank.ru/start/frontend/",
    "sourceChannel": "@tbank_team",
    "description": "Разработка административных панелей и партнерских кабинетов банка на современном Vue 3.",
    "tags": [
      "Vue 3",
      "Composition API",
      "Pinia",
      "TypeScript",
      "Vite"
    ]
  },
  {
    "id": "int-17",
    "companyId": "yandex",
    "company": "Яндекс (Yandex GPT)",
    "title": "Стажёр NLP / LLM Research Engineer",
    "salary": "от 80 000 до 110 000 ₽",
    "format": "Офис",
    "location": "Москва (ул. Льва Толстого)",
    "channel": "@yandex_intern",
    "directionId": "data_science",
    "subTrackId": "ml",
    "url": "https://yandex.ru/yaintern/ml/",
    "applyUrl": "https://yandex.ru/yaintern/ml/",
    "sourceChannel": "@yandex_intern",
    "description": "Участие в обучении и дообучении языковых моделей YandexGPT. Настройка пайплайнов RAG, оценка качества генерации и файнтюнинг.",
    "tags": [
      "PyTorch",
      "Transformers",
      "LLM",
      "RLHF",
      "Python"
    ]
  },
  {
    "id": "int-18",
    "companyId": "kontur",
    "company": "СКБ Контур",
    "title": "Junior Backend Developer (Go / C# / Python)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Екатеринбург / Пермь / Удаленно",
    "channel": "@KonturTech",
    "directionId": "backend",
    "subTrackId": "golang",
    "url": "https://kontur.ru/education/internship",
    "applyUrl": "https://kontur.ru/education/internship",
    "sourceChannel": "@KonturTech",
    "description": "Разработка масштабируемых сервисов Контур.Фокус и Контур.Диадок. Чистая архитектура, code review от признанных экспертов.",
    "tags": [
      "Go",
      "PostgreSQL",
      "Docker",
      "REST API",
      "Git"
    ]
  },
  {
    "id": "int-19",
    "companyId": "t1",
    "company": "Холдинг Т1",
    "title": "Стажёр Java-разработчик (Открытая школа Т1)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@t1career",
    "directionId": "backend",
    "subTrackId": "java",
    "url": "https://career.t1.ru/vacancies/",
    "applyUrl": "https://career.t1.ru/vacancies/",
    "sourceChannel": "@t1career",
    "description": "Обучение и стажировка в Открытой школе Т1 с переходом в штат. Разработка надежных Enterprise-сервисов для крупнейших корпоративных заказчиков.",
    "tags": [
      "Java 21",
      "Spring Boot",
      "Открытая школа Т1",
      "PostgreSQL",
      "Kafka"
    ]
  },
  {
    "id": "int-20",
    "companyId": "t1",
    "company": "Холдинг Т1",
    "title": "Junior DevOps-инженер (Инфраструктура Т1)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@t1career",
    "directionId": "devops",
    "subTrackId": "cicd_docker",
    "url": "https://career.t1.ru/vacancies/",
    "applyUrl": "https://career.t1.ru/vacancies/",
    "sourceChannel": "@t1career",
    "description": "Поддержка и автоматизация инфраструктуры масштабируемых облачных решений Т1 Облако.",
    "tags": [
      "Linux",
      "Docker",
      "CI/CD",
      "Ansible",
      "Т1 Облако"
    ]
  },
  {
    "id": "int-21",
    "companyId": "t1",
    "company": "Холдинг Т1",
    "title": "Стажёр QA Automation (Python / Java)",
    "salary": "от 60 000 до 80 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Ижевск / Удаленно",
    "channel": "@t1career",
    "directionId": "qa",
    "subTrackId": "auto_qa",
    "url": "https://career.t1.ru/vacancies/",
    "applyUrl": "https://career.t1.ru/vacancies/",
    "sourceChannel": "@t1career",
    "description": "Автоматизация тестирования банковских и интеграционных платформ группы Т1.",
    "tags": [
      "QA Automation",
      "Python",
      "Pytest",
      "REST API",
      "Т1"
    ]
  },
  {
    "id": "int-22",
    "companyId": "directum",
    "company": "Directum",
    "title": "Стажёр Web-разработчик (TypeScript / React)",
    "salary": "от 55 000 до 75 000 ₽",
    "format": "Гибрид",
    "location": "Ижевск / Удаленно",
    "channel": "@Life_in_Directum",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://vk.com/student_directum",
    "applyUrl": "https://vk.com/student_directum",
    "sourceChannel": "@Life_in_Directum",
    "description": "Разработка веб-клиента флагманской платформы управления цифровыми процессами и документами Directum RX в Ижевске.",
    "tags": [
      "React",
      "TypeScript",
      "Directum RX",
      "Web Client",
      "Ижевск",
      "Директум"
    ],
    "isActive": false,
    "status": "closed"
  },
  {
    "id": "int-23",
    "companyId": "directum",
    "company": "Directum",
    "title": "Стажёр Backend-разработчик (.NET / Web API)",
    "salary": "от 55 000 до 80 000 ₽",
    "format": "Удаленно",
    "location": "Ижевск / Удаленно",
    "channel": "@Life_in_Directum",
    "directionId": "backend",
    "subTrackId": "java",
    "url": "https://vk.com/student_directum",
    "applyUrl": "https://vk.com/student_directum",
    "sourceChannel": "@Life_in_Directum",
    "description": "Разработка масштабируемого бэкенда интеллектуальной системы управления документами Directum RX. Микросервисы, асинхронная обработка и AI-модули.",
    "tags": [
      "C#",
      ".NET",
      "Directum RX",
      "PostgreSQL",
      "Web API",
      "Ижевск",
      "Директум"
    ],
    "isActive": false,
    "status": "closed"
  },
  {
    "id": "int-24",
    "companyId": "directum",
    "company": "Directum",
    "title": "Стажёр Инженер по тестированию ПО (QA)",
    "salary": "от 50 000 до 65 000 ₽",
    "format": "Гибрид",
    "location": "Ижевск (Офис / Гибрид)",
    "channel": "@Life_in_Directum",
    "directionId": "qa",
    "subTrackId": "manual_qa",
    "url": "https://vk.com/student_directum",
    "applyUrl": "https://vk.com/student_directum",
    "sourceChannel": "@Life_in_Directum",
    "description": "Тестирование веб- и десктоп-клиентов Directum RX, поиск дефектов в бизнес-процессах электронного документооборота.",
    "tags": [
      "Manual QA",
      "Тест-дизайн",
      "Directum RX",
      "Postman",
      "Ижевск",
      "Директум"
    ],
    "isActive": false,
    "status": "closed"
  },
  {
    "id": "int-25",
    "companyId": "kontur",
    "company": "Контур",
    "title": "Стажёр Frontend-разработчик (Контур.Старт)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Екатеринбург / Пермь / Удаленно",
    "channel": "@KonturTech",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://kontur.ru/education/internship",
    "applyUrl": "https://kontur.ru/education/internship",
    "sourceChannel": "@KonturTech",
    "description": "Оплачиваемая стажировка Контур.Старт 2026 с индивидуальным наставником. Разработка современных интерфейсов для экосистемы Контура.",
    "tags": [
      "React",
      "TypeScript",
      "Контур.Старт",
      "Jest",
      "Redux"
    ]
  },
  {
    "id": "int-26",
    "companyId": "kontur",
    "company": "Контур",
    "title": "Стажёр Backend-разработчик (Контур.Старт / Python)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Екатеринбург / Удаленно",
    "channel": "@KonturTech",
    "directionId": "backend",
    "subTrackId": "python",
    "url": "https://kontur.ru/education/internship",
    "applyUrl": "https://kontur.ru/education/internship",
    "sourceChannel": "@KonturTech",
    "description": "Программа стажировки Контур.Старт для начинающих бэкендеров. Решение реальных бизнес-задач под менторством Senior-разработчиков.",
    "tags": [
      "Python",
      "Контур.Старт",
      "PostgreSQL",
      "Docker",
      "FastAPI"
    ]
  },
  {
    "id": "int-27",
    "companyId": "tbank",
    "company": "Т-Банк",
    "title": "Стажёр Python Backend (Т-Банк Финтех)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@tbank_team",
    "directionId": "backend",
    "subTrackId": "python",
    "url": "https://education.tbank.ru/start/python/",
    "applyUrl": "https://education.tbank.ru/start/python/",
    "sourceChannel": "@tbank_team",
    "description": "Разработка ключевых сервисов процессинга и кредитных конвейеров банка. Высокая нагрузка и строгие требования к надежности.",
    "tags": [
      "Python 3.12",
      "FastAPI",
      "PostgreSQL",
      "Kafka",
      "Т-Банк Финтех"
    ]
  },
  {
    "id": "int-28",
    "companyId": "tbank",
    "company": "Т-Банк",
    "title": "Стажёр Site Reliability Engineer / DevOps",
    "salary": "от 80 000 до 105 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@tbank_team",
    "directionId": "devops",
    "subTrackId": "k8s_iac",
    "url": "https://education.tbank.ru/start/python/",
    "applyUrl": "https://education.tbank.ru/start/python/",
    "sourceChannel": "@tbank_team",
    "description": "Обеспечение бесперебойной работы критических сервисов Т-Банка. Автоматизация развертывания и мониторинга сотен микросервисов.",
    "tags": [
      "Kubernetes",
      "Linux",
      "Terraform",
      "Prometheus",
      "Т-Банк SRE"
    ]
  },
  {
    "id": "int-29",
    "companyId": "ozon",
    "company": "Ozon Tech",
    "title": "Стажёр Frontend-разработчик (React / TypeScript)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@ozon_tech_career",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://job.ozon.ru/it/camp/frontend/",
    "applyUrl": "https://job.ozon.ru/it/camp/frontend/",
    "sourceChannel": "@ozon_tech_career",
    "description": "Оплачиваемая стажировка Ozon Camp 2026 в командах маркетплейса. Разработка высоконагруженных витрин, чекаута и кабинетов продавцов.",
    "tags": [
      "React 19",
      "TypeScript",
      "Ozon Camp",
      "Next.js",
      "Tailwind"
    ]
  },
  {
    "id": "int-30",
    "companyId": "ozon",
    "company": "Ozon Tech",
    "title": "Стажёр QA Automation (Go / Python / Ozon Camp)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@ozon_tech_career",
    "directionId": "qa",
    "subTrackId": "auto_qa",
    "url": "https://job.ozon.ru/it/camp/qa/",
    "applyUrl": "https://job.ozon.ru/it/camp/qa/",
    "sourceChannel": "@ozon_tech_career",
    "description": "Автоматизация тестирования высоконагруженных микросервисов логистики Ozon. Работа с протоколами gRPC, очередями Kafka и базами PostgreSQL.",
    "tags": [
      "QA Auto",
      "Go",
      "Python",
      "gRPC",
      "Ozon Camp",
      "Kafka"
    ]
  },
  {
    "id": "int-31",
    "companyId": "avito",
    "company": "Avito Tech",
    "title": "Стажёр Frontend-разработчик (Авито Старт)",
    "salary": "от 70 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@avito_tech",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://start.avito.ru/tech",
    "applyUrl": "https://start.avito.ru/tech",
    "sourceChannel": "@avito_tech",
    "description": "Программа стажировки Авито Старт: разработка ключевых разделов Avito.ru с миллионной аудиторией. Дизайн-система, микрофронтенды и высокие стандарты качества.",
    "tags": [
      "React",
      "TypeScript",
      "Авито Старт",
      "SSR",
      "Redux Toolkit"
    ]
  },
  {
    "id": "int-32",
    "companyId": "avito",
    "company": "Avito Tech",
    "title": "Стажёр Backend-разработчик (Python / Go / Авито Старт)",
    "salary": "от 75 000 до 100 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Самара / Удаленно",
    "channel": "@avito_tech",
    "directionId": "backend",
    "subTrackId": "python",
    "url": "https://start.avito.ru/tech",
    "applyUrl": "https://start.avito.ru/tech",
    "sourceChannel": "@avito_tech",
    "description": "Разработка распределенных микросервисов поиска и рекомендаций Авито. Решение алгоритмических задач и обработка терабайтов данных под руководством Senior ментора.",
    "tags": [
      "Python 3.12",
      "Golang",
      "PostgreSQL",
      "Kafka",
      "Авито Старт"
    ]
  },
  {
    "id": "int-33",
    "companyId": "vk",
    "company": "VK (ВКонтакте)",
    "title": "Стажёр Web-разработчик (Frontend React / VK Team)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Санкт-Петербург / Москва / Удаленно",
    "channel": "@vk_team",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://internship.vk.company/vacancy",
    "applyUrl": "https://internship.vk.company/vacancy",
    "sourceChannel": "@vk_team",
    "description": "Оплачиваемая стажировка VK Team: создание веб-интерфейсов ВКонтакте, VK Видео и VK Мессенджера на стеке React, TypeScript и библиотеки VKUI.",
    "tags": [
      "React",
      "TypeScript",
      "VKUI",
      "VK Mini Apps",
      "VK Team"
    ]
  },
  {
    "id": "int-34",
    "companyId": "vk",
    "company": "VK (ВКонтакте)",
    "title": "Стажёр Data Scientist / ML Engineer (VK Team)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Санкт-Петербург / Москва / Гибрид",
    "channel": "@vk_team",
    "directionId": "data_science",
    "subTrackId": "ml",
    "url": "https://internship.vk.company/vacancy",
    "applyUrl": "https://internship.vk.company/vacancy",
    "sourceChannel": "@vk_team",
    "description": "Разработка рекомендательных систем ленты, клипов и музыки ВКонтакте. Обучение моделей ранжирования на огромных графах социальных связей.",
    "tags": [
      "Python",
      "PyTorch",
      "RecSys",
      "NLP",
      "VK Team",
      "BigData"
    ]
  },
  {
    "id": "int-35",
    "companyId": "tbank",
    "company": "Т-Банк",
    "title": "Стажёр Golang Backend-разработчик (Т-Банк Финтех)",
    "salary": "от 80 000 до 105 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@tbank_team",
    "directionId": "backend",
    "subTrackId": "golang",
    "url": "https://education.tbank.ru/start/go/",
    "applyUrl": "https://education.tbank.ru/start/go/",
    "sourceChannel": "@tbank_team",
    "description": "Разработка высокопроизводительных микросервисов платежного контура Т-Банка. Экстремальные нагрузки, строгая отказоустойчивость и менторская программа.",
    "tags": [
      "Go",
      "gRPC",
      "PostgreSQL",
      "Kafka",
      "Т-Банк Финтех"
    ]
  },
  {
    "id": "int-36",
    "companyId": "tbank",
    "company": "Т-Банк",
    "title": "Стажёр QA Automation Engineer (Java / Python / Т-Банк)",
    "salary": "от 65 000 до 85 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@tbank_team",
    "directionId": "qa",
    "subTrackId": "auto_qa",
    "url": "https://education.tbank.ru/start/java/",
    "applyUrl": "https://education.tbank.ru/start/java/",
    "sourceChannel": "@tbank_team",
    "description": "Автоматизация тестирования банковских платформ, инвестиций и мобильного банка. Создание надежных автотестов и интеграция в CI/CD.",
    "tags": [
      "QA Automation",
      "Java",
      "Python",
      "Rest-Assured",
      "Т-Банк"
    ]
  },
  {
    "id": "int-37",
    "companyId": "kontur",
    "company": "Контур",
    "title": "Стажёр QA-инженер (Контур.Старт 2026)",
    "salary": "от 60 000 до 80 000 ₽",
    "format": "Удаленно",
    "location": "Екатеринбург / Пермь / Удаленно",
    "channel": "@KonturTech",
    "directionId": "qa",
    "subTrackId": "manual_qa",
    "url": "https://kontur.ru/education/internship",
    "applyUrl": "https://kontur.ru/education/internship",
    "sourceChannel": "@KonturTech",
    "description": "Программа стажировки Контур.Старт 2026 для инженеров по тестированию. Тестирование веб-сервисов Диадок, Фокус и Бухгалтерия с персональным наставником.",
    "tags": [
      "Контур.Старт",
      "Manual QA",
      "Тест-дизайн",
      "API",
      "Контур"
    ]
  },
  {
    "id": "int-38",
    "companyId": "directum",
    "company": "Directum",
    "title": "Стажёр Backend C# / .NET Developer (Directum RX)",
    "salary": "от 60 000 до 85 000 ₽",
    "format": "Гибрид",
    "location": "Ижевск (Офис / Гибрид)",
    "channel": "@Life_in_Directum",
    "directionId": "backend",
    "subTrackId": "python",
    "url": "https://vk.com/student_directum",
    "applyUrl": "https://vk.com/student_directum",
    "sourceChannel": "@Life_in_Directum",
    "description": "Официальная программа стажировок Directum: разработка ядра интеллектуальной платформы управления цифровыми процессами и документами Directum RX в Ижевске под менторством экспертов.",
    "tags": [
      "Directum RX",
      "C#",
      ".NET Core",
      "PostgreSQL",
      "Ижевск",
      "Директум",
      "Стажировка"
    ],
    "isActive": false,
    "status": "closed"
  },
  {
    "id": "int-39",
    "companyId": "tbank",
    "company": "Т-Банк",
    "title": "Стажёр Java-разработчик (Т-Банк Финтех)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@tbank_team",
    "directionId": "backend",
    "subTrackId": "java",
    "url": "https://education.tbank.ru/start/java/",
    "applyUrl": "https://education.tbank.ru/start/java/",
    "sourceChannel": "@tbank_team",
    "description": "Оплачиваемая финтех-стажировка Т-Банк Старт: разработка отказоустойчивых бэкенд-микросервисов на Java 21, Spring Boot 3 и Kafka для платежных и расчетных систем с ментором.",
    "tags": [
      "Java 21",
      "Spring Boot 3",
      "Kafka",
      "PostgreSQL",
      "Т-Банк Старт"
    ]
  },
  {
    "id": "int-40",
    "companyId": "yandex",
    "company": "Яндекс",
    "title": "Стажёр Frontend-разработчик (React / TypeScript)",
    "salary": "от 75 000 до 100 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Екатеринбург / Санкт-Петербург",
    "channel": "@yandex_intern",
    "directionId": "frontend",
    "subTrackId": "react",
    "url": "https://yandex.ru/yaintern/frontend/",
    "applyUrl": "https://yandex.ru/yaintern/frontend/",
    "sourceChannel": "@yandex_intern",
    "description": "Оплачиваемая стажировка в Яндексе (Young Con): разработка сложных интерфейсов сервисов Поиска, Маркета и Go на React, TypeScript, SSR и микрофронтендах.",
    "tags": [
      "React",
      "TypeScript",
      "Next.js",
      "Redux",
      "Яндекс Интерны"
    ]
  },
  {
    "id": "int-41",
    "companyId": "ozon",
    "company": "Ozon Tech",
    "title": "Junior / Intern C# Backend Developer (Ozon Camp)",
    "salary": "от 80 000 до 105 000 ₽",
    "format": "Удаленно",
    "location": "Москва / Удаленно",
    "channel": "@ozon_tech_career",
    "directionId": "backend",
    "subTrackId": "java",
    "url": "https://job.ozon.ru/it/camp/csharp/",
    "applyUrl": "https://job.ozon.ru/it/camp/csharp/",
    "sourceChannel": "@ozon_tech_career",
    "description": "Программа Ozon Camp: разработка высоконагруженных распределенных сервисов финансовой платформы и фулфилмента на C# и .NET 8 с персональным наставником.",
    "tags": [
      "C#",
      ".NET 8",
      "ASP.NET Core",
      "Ozon Camp",
      "PostgreSQL",
      "Kafka"
    ]
  },
  {
    "id": "int-42",
    "companyId": "avito",
    "company": "Avito Tech",
    "title": "Стажёр-аналитик данных / Data Analyst (Авито Старт)",
    "salary": "от 75 000 до 95 000 ₽",
    "format": "Гибрид",
    "location": "Москва / Санкт-Петербург / Удаленно",
    "channel": "@avito_tech",
    "directionId": "data_science",
    "subTrackId": "analytics",
    "url": "https://start.avito.ru/analysts-internship",
    "applyUrl": "https://start.avito.ru/analysts-internship",
    "sourceChannel": "@avito_tech",
    "description": "Оплачиваемая программа стажировки Авито Старт для аналитиков данных: анализ пользовательского поведения, проведение A/B тестов, расчет продуктовых метрик и дашборды.",
    "tags": [
      "SQL",
      "Python",
      "A/B тесты",
      "Аналитика данных",
      "Авито Старт"
    ]
  },
  {
    "id": "int-43",
    "companyId": "vk",
    "company": "VK (ВКонтакте)",
    "title": "Стажёр Mobile-разработчик (Android / iOS / VK Team)",
    "salary": "от 70 000 до 90 000 ₽",
    "format": "Удаленно",
    "location": "Санкт-Петербург / Москва / Удаленно",
    "channel": "@vk_team",
    "directionId": "mobile",
    "subTrackId": "android",
    "url": "https://internship.vk.company/vacancy",
    "applyUrl": "https://internship.vk.company/vacancy",
    "sourceChannel": "@vk_team",
    "description": "Официальная программа стажировок VK Team: разработка ключевых фичей мобильных приложений ВКонтакте, VK Музыка и VK Видео на Kotlin и Swift под менторством экспертов.",
    "tags": [
      "Android",
      "Kotlin",
      "iOS",
      "Swift",
      "VK Team",
      "Стажировка"
    ]
  }
];

export const SEED_INTERNSHIPS = ALL_INTERNSHIPS;


// Target public channels for automated HTTP checking and parsing
export const MONITORED_TG_CHANNELS = [
  'tbank_team',
  'tbank_career',
  'tinkoff_jobs',
  'KonturTech',
  'kontur_career',
  'Life_in_Directum',
  'directum_career',
  't1career',
  't1_holding',
  'yandex_intern',
  'yandex',
  'ozon_tech_career',
  'sber_careers',
  'avito_tech',
  'vk_team',
  'forjunior',
  'it_internships',
  'normrabota',
  'tproger_jobs',
];

// Rich metadata for all monitored Telegram channels (verified real active channels)
export const ALL_TARGET_TG_CHANNELS = [
  // Крупнейшие живые Telegram-агрегаторы стажировок и Junior IT-вакансий
  { handle: '@young_june', companyId: 'aggregator', company: 'Young & Junior', name: 'Young & Junior — вакансии IT', category: 'Живой агрегатор Junior и стажировок в РФ', url: 'https://t.me/young_june' },
  { handle: '@juno_jobs', companyId: 'aggregator', company: 'junojobs', name: 'junojobs → стажировки в IT', category: 'Ежедневные подборки Junior и стажировок', url: 'https://t.me/juno_jobs' },
  { handle: '@yuniorapp', companyId: 'aggregator', company: 'Юниор', name: 'Юниор: стажировки и вакансии', category: 'Стажировки и вакансии для начинающих', url: 'https://t.me/yuniorapp' },
  { handle: '@young_intern', companyId: 'aggregator', company: 'Young Стажёр', name: 'Young Стажёр — подборки', category: 'Свежие стажировки для начинающих', url: 'https://t.me/young_intern' },
  { handle: '@jun_jobs', companyId: 'aggregator', company: 'Junior Jobs', name: 'Junior IT Jobs & Internships', category: 'Вакансии Ozon Tech, hh.ru и прямо в TG', url: 'https://t.me/jun_jobs' },
  { handle: '@stazhirovki_it', companyId: 'aggregator', company: 'Стажировки в IT', name: 'Стажировки в IT', category: 'Прямые стажировки со ссылками на hh.ru', url: 'https://t.me/stazhirovki_it' },
  { handle: '@junior_it_jobs', companyId: 'aggregator', company: 'Junior IT Jobs', name: 'Junior Вакансии / Работа в IT', category: 'Junior-позиции с прямыми ссылками', url: 'https://t.me/junior_it_jobs' },
  { handle: '@junior_vacancies', companyId: 'aggregator', company: 'Junior Vacancies', name: 'Вакансии и стажировки для начинающих', category: 'Разработка, QA и аналитика', url: 'https://t.me/junior_vacancies' },
  { handle: '@careerspace', companyId: 'aggregator', company: 'Careerspace', name: 'Careerspace — IT и Digital', category: 'Вакансии от проверенных IT-компаний', url: 'https://t.me/careerspace' },
  { handle: '@geekjobs', companyId: 'aggregator', company: 'GeekJob', name: 'Job in IT & Digital', category: 'IT-вакансии с прямыми откликами', url: 'https://t.me/geekjobs' },
  { handle: '@itjobsfeed', companyId: 'aggregator', company: 'Jobs Feed', name: 'Jobs Feed IT & Digital', category: 'Прямые IT-вакансии в Telegram', url: 'https://t.me/itjobsfeed' },
  { handle: '@itjobs_ru', companyId: 'aggregator', company: 'IT Jobs Russia', name: 'IT Jobs Russia', category: 'IT-вакансии по РФ', url: 'https://t.me/itjobs_ru' },
  { handle: '@normrabota', companyId: 'aggregator', company: 'Норм работа', name: 'Норм работа: Стажировки и Junior', category: 'Оплачиваемые стажировки и стартапы', url: 'https://t.me/normrabota' },
  { handle: '@habr_career', companyId: 'aggregator', company: 'Хабр Карьера', name: 'Хабр Карьера', category: 'Официальный канал Хабр Карьеры', url: 'https://t.me/habr_career' },
  // Официальные карьерные Telegram-каналы IT-компаний РФ
  { handle: '@avito_career', companyId: 'avito', company: 'Авито', name: 'Avito Career', category: 'Официальный карьерный канал Авито', url: 'https://t.me/avito_career' },
  { handle: '@ozoncamp', companyId: 'ozon', company: 'Ozon Tech', name: 'Ozon Camp & Стажировки', category: 'Стажировки в Ozon Tech', url: 'https://t.me/ozoncamp' },
  { handle: '@ozon_tech', companyId: 'ozon', company: 'Ozon Tech', name: 'Ozon Tech', category: 'Инженерный канал Ozon Tech', url: 'https://t.me/ozon_tech' },
  { handle: '@tbank_team', companyId: 'tbank', company: 'Т-Банк', name: 'Работа в Т-Банке', category: 'Стажировки и карьера в Т-Банке', url: 'https://t.me/tbank_team' },
  { handle: '@tbank_education', companyId: 'tbank', company: 'Т-Банк', name: 'Т-Образование (Т-Банк)', category: 'Официальный образовательный канал Т-Банка', url: 'https://t.me/tbank_education' },
  { handle: '@t_tech', companyId: 'tbank', company: 'Т-Банк', name: 'Т-Технологии', category: 'Инженерный канал Т-Банка', url: 'https://t.me/t_tech' },
  { handle: '@t1career', companyId: 't1', company: 'Холдинг Т1', name: 'Команда T1', category: 'Интенсивы и карьера в Т1', url: 'https://t.me/t1career' },
  { handle: '@KonturTech', companyId: 'kontur', company: 'СКБ Контур', name: 'Технологии в Контуре', category: 'Контур.Старт & Junior IT', url: 'https://t.me/KonturTech' },
  { handle: '@kontur_student', companyId: 'kontur', company: 'СКБ Контур', name: 'Контур.Студент', category: 'Официальный студенческий канал Контура', url: 'https://t.me/kontur_student' },
  { handle: '@Life_in_Directum', companyId: 'directum', company: 'Directum', name: 'Жизнь в Directum (Ижевск)', category: 'Разработка Directum RX в Ижевске', url: 'https://t.me/Life_in_Directum' },
  { handle: '@yandex_intern', companyId: 'yandex', company: 'Яндекс', name: 'Яндекс для стажёров', category: 'Young Con & Интерны', url: 'https://t.me/yandex_intern' },
  { handle: '@Young_and_Yandex', companyId: 'yandex', company: 'Яндекс', name: 'Young&&Yandex', category: 'Официальный канал стажировок и образования Яндекса', url: 'https://t.me/Young_and_Yandex' },
  { handle: '@ozon_bank_intern', companyId: 'ozon', company: 'Ozon Банк', name: 'Стажировки Ozon Банк', category: 'Официальные финтех-стажировки Ozon Банка', url: 'https://t.me/ozon_bank_intern' },
  { handle: '@AvitoTech', companyId: 'avito', company: 'Avito Tech', name: 'AvitoTech', category: 'Официальный инженерный канал Авито (буткемпы и стажировки)', url: 'https://t.me/AvitoTech' },
  { handle: '@alfafuture', companyId: 'alfa', company: 'Альфа-Банк', name: 'Альфа-Будущее', category: 'Официальные стажировки Альфа-Банка для студентов', url: 'https://t.me/alfafuture' },
  { handle: '@alfabank_career', companyId: 'alfa', company: 'Альфа-Банк', name: 'Карьера в Альфа-Банке', category: 'Официальный карьерный канал Альфа-Банка', url: 'https://t.me/alfabank_career' },
  { handle: '@vkjobs', companyId: 'vk', company: 'VK (ВКонтакте)', name: 'VK Team', category: 'Официальный карьерный канал VK', url: 'https://t.me/vkjobs' },
  { handle: '@vtb_career', companyId: 'vtb', company: 'ВТБ', name: 'Карьера в ВТБ', category: 'Официальный карьерный канал ВТБ', url: 'https://t.me/vtb_career' },
  { handle: '@kaspersky_career', companyId: 'kaspersky', company: 'Лаборатория Касперского', name: 'Карьера в Kaspersky (SafeBoard)', category: 'Стажировки SafeBoard и вакансии Kaspersky', url: 'https://t.me/kaspersky_career' },
  { handle: '@changellenge', companyId: 'aggregator', company: 'Changellenge', name: 'Changellenge >>', category: 'Подборки стажировок Сбер, Альфа-Банк, X5, Т-Банк', url: 'https://t.me/changellenge' },
];

// Target career websites and employer open portals
export const CAREER_WEBSITES_DATA = [
  {
    id: 'site-directum',
    companyId: 'directum',
    company: 'Directum',
    name: 'Карьерный портал Directum (Ижевск)',
    url: 'https://career.directum.ru/',
    category: 'Прямой карьерный сайт вендора Directum RX',
    type: 'direct_site',
    city: 'Ижевск',
  },
  {
    id: 'site-kontur',
    companyId: 'kontur',
    company: 'СКБ Контур',
    name: 'Контур.Старт & Вакансии СКБ Контур',
    url: 'https://kontur.ru/education/internship',
    category: 'Официальный студенческий портал карьеры Контура',
    type: 'direct_site',
    city: 'Екатеринбург / Удаленно',
  },
  {
    id: 'site-tbank',
    companyId: 'tbank',
    company: 'Т-Банк',
    name: 'Т-Банк Финтех Старт',
    url: 'https://education.tbank.ru/start/',
    category: 'Официальные стажировки Т-Банка',
    type: 'direct_site',
    city: 'Москва / Удаленно',
  },
  {
    id: 'site-t1',
    companyId: 't1',
    company: 'Холдинг Т1',
    name: 'Открытая школа Т1 & Карьера',
    url: 'https://career.t1.ru/vacancies/',
    category: 'Официальный образовательный интенсив Т1',
    type: 'direct_site',
    city: 'Москва / Удаленно',
  },
  {
    id: 'habr-directum',
    companyId: 'directum',
    company: 'Directum',
    name: 'Хабр Карьера: Directum',
    url: 'https://career.habr.com/companies/directum/vacancies',
    category: 'Открытый профиль работодателя Directum (Ижевск)',
    type: 'habr_career',
    city: 'Ижевск / Удаленно',
  },
  {
    id: 'habr-kontur',
    companyId: 'kontur',
    company: 'СКБ Контур',
    name: 'Хабр Карьера: СКБ Контур',
    url: 'https://career.habr.com/companies/kontur/vacancies',
    category: 'Открытый профиль работодателя СКБ Контур',
    type: 'habr_career',
    city: 'Екатеринбург / Удаленно',
  },
  {
    id: 'habr-tbank',
    companyId: 'tbank',
    company: 'Т-Банк',
    name: 'Хабр Карьера: Т-Банк',
    url: 'https://career.habr.com/companies/tinkoff/vacancies',
    category: 'Открытый профиль работодателя Т-Банк',
    type: 'habr_career',
    city: 'Москва / Удаленно',
  },
  {
    id: 'habr-t1',
    companyId: 't1',
    company: 'Холдинг Т1',
    name: 'Хабр Карьера: Холдинг Т1',
    url: 'https://career.habr.com/companies/t1-group/vacancies',
    category: 'Открытый профиль работодателя Холдинг Т1',
    type: 'habr_career',
    city: 'Москва / Удаленно',
  },
  {
    id: 'habr-yandex',
    companyId: 'yandex',
    company: 'Яндекс',
    name: 'Хабр Карьера: Яндекс',
    url: 'https://career.habr.com/companies/yandex/vacancies',
    category: 'Открытый профиль работодателя Яндекс',
    type: 'habr_career',
    city: 'Москва / Гибрид',
  },
  {
    id: 'habr-ozon',
    companyId: 'ozon',
    company: 'Ozon Tech',
    name: 'Хабр Карьера: Ozon',
    url: 'https://career.habr.com/companies/ozon/vacancies',
    category: 'Открытый профиль работодателя Ozon Tech',
    type: 'habr_career',
    city: 'Москва / Удаленно',
  },
  {
    id: 'habr-sber',
    companyId: 'sber',
    company: 'Сбер',
    name: 'Хабр Карьера: Сбер',
    url: 'https://career.habr.com/companies/sber/vacancies',
    category: 'Открытый профиль работодателя Сбер',
    type: 'habr_career',
    city: 'Москва / Офис',
  },
  {
    id: 'site-yandex',
    companyId: 'yandex',
    company: 'Яндекс',
    name: 'Яндекс Интерны & Young Con',
    url: 'https://yandex.ru/yaintern/',
    category: 'Официальный портал стажировок Яндекса',
    type: 'direct_site',
    city: 'Москва / Гибрид',
  },
  {
    id: 'site-ozon',
    companyId: 'ozon',
    company: 'Ozon Tech',
    name: 'Ozon Camp & Карьера в IT',
    url: 'https://job.ozon.ru/it/camp/',
    category: 'Официальный карьерный портал Ozon Tech',
    type: 'direct_site',
    city: 'Москва / Удаленно',
  },
  {
    id: 'site-sber',
    companyId: 'sber',
    company: 'Сбер',
    name: 'Сбер Карьера & SberSeasons',
    url: 'https://sbergraduate.ru/sberseasons-moscow/',
    category: 'Официальная программа стажировок Сбера',
    type: 'direct_site',
    city: 'Москва / Офис',
  },
  {
    id: 'site-avito',
    companyId: 'avito',
    company: 'Авито',
    name: 'Карьера в Avito Tech',
    url: 'https://start.avito.ru/internships',
    category: 'Официальная программа стажировок Авито',
    type: 'direct_site',
    city: 'Москва / Санкт-Петербург',
  },
];

// Tracking scan status
export const LAST_SCAN_STATUS = {
  lastScanAt: new Date().toISOString(),
  channelsChecked: ALL_TARGET_TG_CHANNELS.length,
  websitesChecked: CAREER_WEBSITES_DATA.length,
  parsedCount: 16,
  savedCount: 16,
  sentPushes: 0,
  totalActive: 16,
};

// Cache of already notified users to avoid duplicate notifications
const notifiedKeys = new Set();

// In-memory cache for pre-gzipped static assets to optimize TTFB and eliminate CPU spikes on Render
const staticGzipCache = new Map();

// HTTP Health Check and Parser API server for Koyeb / Cloud Web Service
export const server = http.createServer(async (req, res) => {
  // CORS headers for WebApp integration
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];
  const normalizedPath = urlPath.replace(/\/+$/, '') || '/';

  if (
    normalizedPath === '/health' ||
    normalizedPath === '/healthz' ||
    normalizedPath === '/live' ||
    normalizedPath === '/ready'
  ) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(
      JSON.stringify({
        status: 'ok',
        uptime: process.uptime(),
        bot: BOT_USERNAME,
        channelsCount: ALL_TARGET_TG_CHANNELS.length,
        websitesCount: CAREER_WEBSITES_DATA.length,
        lastScan: LAST_SCAN_STATUS,
      })
    );
    return;
  }

  if (urlPath === '/status') {
    let vkInfo = { status: 'standby', bot: 'IT-Старт VK Бот' };
    try {
      const { getVkBotStatus } = await import('./vk_bot.mjs');
      vkInfo = getVkBotStatus();
    } catch {}

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        status: 'ok',
        bot: BOT_USERNAME,
        uptime: process.uptime(),
        companiesCount: COMPANIES_DATA.length,
        channelsCount: ALL_TARGET_TG_CHANNELS.length,
        websitesCount: CAREER_WEBSITES_DATA.length,
        lastScan: LAST_SCAN_STATUS,
        tg: {
          bot: 'IT-Старт Telegram Бот',
          username: BOT_USERNAME,
          status: BOT_TOKEN ? 'active' : 'fallback',
          mode: BOT_TOKEN ? 'live' : 'fallback',
          tokenConfigured: Boolean(BOT_TOKEN),
          subscribersCount: tgSubscribers.size,
        },
        vk: vkInfo,
      })
    );
    return;
  }

  if (urlPath === '/scan' || urlPath === '/parse' || urlPath === '/sync') {
    const result = await scanChannelsAndSyncSupabase(true);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'scan_completed', result }));
    return;
  }

  if (urlPath === '/vacancies') {
    const vacancies = await getActiveInternships();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(vacancies));
    return;
  }

  if (urlPath === '/notify' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const { chatId, text, platform, applyUrl, url, actionButton } = parsed;
        if (!chatId || !text) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'chatId and text are required' }));
          return;
        }

        const isVkTarget = platform === 'vk' || String(chatId).startsWith('vk_');
        const directUrl = actionButton?.url || applyUrl || url;
        const actionLabel = actionButton?.text || (directUrl?.includes('t.me') ? '🔗 Открыть пост' : '🔗 Откликнуться');

        if (isVkTarget) {
          const { sendVkNotification, createVkKeyboard, VK_APP_ID, registerVkSubscriber, cleanVkPeerId } = await import('./vk_bot.mjs');
          const cleanPeerId = cleanVkPeerId(chatId);

          // Auto-register VK subscriber so future monitoring pushes also deliver
          registerVkSubscriber(cleanPeerId, { first_name: 'Пользователь VK' }).catch((e) =>
            console.warn('[Notify Auto-Sub]', e.message)
          );

          const keyboard = createVkKeyboard({
            inline: true,
            buttons: [
              [{ label: '🚀 Открыть в Mini App', app_id: VK_APP_ID }],
              ...(directUrl
                ? [[{ label: actionLabel || '🔗 Откликнуться на вакансию', link: directUrl }]]
                : [[{ label: '🌐 Веб-сайт', link: PUBLIC_WEB_URL }]]),
            ],
          });
          const vkRes = await sendVkNotification(cleanPeerId, text, { keyboard, checkPermission: false, applyUrl: directUrl });

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              success: vkRes.ok,
              messageId: vkRes.messageId,
              error: vkRes.error,
              errorCode: vkRes.errorCode,
            })
          );
          return;
        }

        const tgKeyboard = [
          [{ text: '🚀 Открыть IT-Старт', web_app: { url: WEBAPP_URL } }],
          ...(directUrl ? [[{ text: actionLabel || '🔗 Откликнуться на вакансию', url: directUrl }]] : [[{ text: '💬 Бот @' + BOT_USERNAME, url: `https://t.me/${BOT_USERNAME}` }]]),
        ];

        const tgRes = await callTelegram('sendMessage', {
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: tgKeyboard,
          },
        });

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: tgRes.ok, messageId: tgRes.result?.message_id, error: tgRes.description }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
    });
    return;
  }

  if (urlPath === '/subscribe' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const { chatId, username, firstName, directions, sub_tracks, platform } = parsed;
        const isActive = parsed.isActive !== false && parsed.is_active !== false;
        if (!chatId) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: false, error: 'chatId is required' }));
          return;
        }

        const isVkTarget = platform === 'vk' || String(chatId).startsWith('vk_');

        if (isVkTarget) {
          const { registerVkSubscriber, sendVkNotification, cleanVkPeerId } = await import('./vk_bot.mjs');
          const cleanPeerId = cleanVkPeerId(chatId);
          const sub = await registerVkSubscriber(cleanPeerId, {
            username,
            first_name: firstName,
            directions,
            sub_tracks,
            is_active: isActive,
          });

          // Deliver immediate confirmation push in VK only when notifications are enabled
          if (isActive) {
            sendVkNotification(
              cleanPeerId,
              `🎉 Уведомления IT-Старт ВКонтакте успешно активированы!\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `Вы первыми узнаете о новых оплачиваемых стажировках от ведущих работодателей под ваш стек.`
            ).catch(() => {});
          }

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ success: true, subscriber: sub }));
          return;
        }

        const sub = await registerTgSubscriber(chatId, {
          username,
          first_name: firstName,
          directions,
          sub_tracks,
          is_active: isActive,
        });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, subscriber: sub }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: false, error: e.message }));
      }
    });
    return;
  }

  if (urlPath === '/vk/status') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    try {
      const { getVkBotStatus } = await import('./vk_bot.mjs');
      res.end(JSON.stringify(getVkBotStatus()));
    } catch {
      res.end(JSON.stringify({ status: 'standby', bot: 'IT-Старт VK Бот' }));
    }
    return;
  }

  if (urlPath === '/vk/latest-user') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    try {
      const { getLatestVkUser } = await import('./vk_bot.mjs');
      const latest = await getLatestVkUser();
      res.end(JSON.stringify(latest));
    } catch (err) {
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (urlPath === '/vk/check-permission') {
    const parsedUrl = new URL(req.url, 'http://localhost');
    const userId = parsedUrl.searchParams.get('user_id');
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    try {
      const { isMessagesFromGroupAllowed } = await import('./vk_bot.mjs');
      const result = await isMessagesFromGroupAllowed(userId);
      res.end(JSON.stringify(result));
    } catch (err) {
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  // -------------------------------------------------------------
  // Static Web File Serving for Render (Enables VPN-free access in Russia & VK Mini App)
  // -------------------------------------------------------------
  if (fs.existsSync(DIST_DIR)) {
    let cleanPath = urlPath.replace(/^\/it-start\/?/, '/');
    if (cleanPath === '' || cleanPath === '/') {
      cleanPath = '/index.html';
    }

    const safePath = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
    const candidateFile = path.join(DIST_DIR, safePath);

    const MIME_TYPES = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.ico': 'image/x-icon',
      '.webp': 'image/webp',
      '.woff2': 'font/woff2',
      '.woff': 'font/woff',
      '.ttf': 'font/ttf',
      '.txt': 'text/plain; charset=utf-8',
    };

    const CSP_FRAME_ANCESTORS =
      "frame-ancestors 'self' https://vk.com https://*.vk.com https://vk.ru https://*.vk.ru https://m.vk.com https://m.vk.ru https://vk-apps.com https://*.vk-apps.com https://mail.ru https://*.mail.ru https://telegram.org https://*.telegram.org https://web.telegram.org;";

    const serveStaticFile = (filePath, contentType, isImmutable, isHtml) => {
      try {
        const stat = fs.statSync(filePath);
        const mtime = stat.mtime.toUTCString();
        if (req.headers['if-modified-since'] === mtime) {
          res.writeHead(304);
          res.end();
          return;
        }

        const headers = {
          'Content-Type': contentType,
          'Last-Modified': mtime,
          'Cache-Control': isImmutable
            ? 'public, max-age=31536000, immutable'
            : isHtml
            ? 'no-cache, must-revalidate'
            : 'public, max-age=3600, must-revalidate',
        };

        if (isHtml) {
          headers['Content-Security-Policy'] = CSP_FRAME_ANCESTORS;
        }

        const acceptEncoding = req.headers['accept-encoding'] || '';
        const ext = path.extname(filePath).toLowerCase();
        const isCompressible = ['.js', '.mjs', '.css', '.html', '.json', '.svg', '.txt'].includes(ext);

        if (isCompressible && /\bgzip\b/.test(acceptEncoding)) {
          headers['Content-Encoding'] = 'gzip';
          headers['Vary'] = 'Accept-Encoding';

          const cacheKey = `${filePath}:${stat.mtimeMs}:${stat.size}`;
          let gzipped = staticGzipCache.get(cacheKey);
          if (!gzipped) {
            const rawContent = fs.readFileSync(filePath);
            gzipped = zlib.gzipSync(rawContent, { level: 6 });
            staticGzipCache.set(cacheKey, gzipped);
          }
          headers['Content-Length'] = gzipped.length;
          res.writeHead(200, headers);
          res.end(gzipped);
        } else {
          headers['Content-Length'] = stat.size;
          res.writeHead(200, headers);
          fs.createReadStream(filePath).pipe(res);
        }
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found\n');
      }
    };

    if (fs.existsSync(candidateFile) && fs.statSync(candidateFile).isFile()) {
      const ext = path.extname(candidateFile).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutableAsset = cleanPath.startsWith('/assets/');
      serveStaticFile(candidateFile, contentType, isImmutableAsset, ext === '.html');
      return;
    }

    // SPA Fallback: if not an asset request (no file extension), return dist/index.html
    const hasExtension = path.extname(cleanPath).length > 0;
    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (!hasExtension && fs.existsSync(indexHtml)) {
      serveStaticFile(indexHtml, 'text/html; charset=utf-8', false, true);
      return;
    }
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end('IT-Старт Telegram & VK Bot & Parser работает 24/7! (Koyeb & Cloud Health Check OK)\n');
});

if (process.env.NODE_ENV !== 'test') {
  const isDirectRun =
    Boolean(process.argv[1]) &&
    !process.argv[1].includes('vk_bot') &&
    !process.argv[1].includes('sync') &&
    (path.basename(process.argv[1]) === 'bot.mjs' || path.basename(process.argv[1]) === 'bot.js');

  if (isDirectRun) {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`🌐 HTTP сервер запущен на порту ${PORT} (Koyeb / Cloud Health Check & Parser API)`);
    }).on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.warn(`[HTTP] Порт ${PORT} уже занят, процесс продолжает работу.`);
      } else {
        console.error('[HTTP Server Error]', err);
      }
    });

    // Graceful shutdown handling for container environments (Koyeb / Docker / Kubernetes)
    const gracefulShutdown = (signal) => {
      console.log(`[Shutdown] Получен сигнал ${signal}, корректное завершение работы сервиса...`);
      isRunning = false;
      try {
        import('./vk_bot.mjs')
          .then(({ stopVkBot }) => {
            try {
              stopVkBot();
            } catch {}
          })
          .catch(() => {});
      } catch {}

      if (server && server.listening) {
        server.close(() => {
          console.log('[Shutdown] HTTP сервер успешно закрыт.');
          process.exit(0);
        });
        setTimeout(() => {
          console.warn('[Shutdown] Принудительное завершение по таймауту.');
          process.exit(0);
        }, 5000).unref();
      } else {
        process.exit(0);
      }
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Check if bot tokens are provided
    if (!BOT_TOKEN) {
      console.log('='.repeat(70));
      console.log('⚡ IT-Старт Telegram & VK Bot Runner');
      console.log('='.repeat(70));
      console.log('⚠️  Внимание: TELEGRAM_BOT_TOKEN не указан!');
      console.log('');
      console.log(`HTTP Health Check сервер продолжает работать на порту ${PORT} (Koyeb / Cloud Web Service).`);
      console.log('Чтобы бот отвечал в Telegram, укажите токен в переменных окружения Koyeb (Environment Variables):');
      console.log('  TELEGRAM_BOT_TOKEN=<ТОКЕН_БОТА>');
      console.log('Для VK-бота укажите:');
      console.log('  VK_BOT_TOKEN=<ТОКЕН_СООБЩЕСТВА_VK>');
      console.log('='.repeat(70));
    }
  }
}

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function callTelegram(method, payload = {}) {
  if (!BOT_TOKEN) return { ok: false, description: 'BOT_TOKEN is missing' };
  const res = await fetch(`${API_BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

/**
 * Detect direction and sub-track from vacancy title and body text
 */
export function detectVacancyTrack(title = '', text = '') {
  const combined = `${title} ${text}`.toLowerCase();

  if (
    combined.includes('react') ||
    combined.includes('frontend') ||
    combined.includes('фронтенд') ||
    combined.includes('typescript') ||
    combined.includes('vue') ||
    combined.includes('angular') ||
    combined.includes('веб-разработчик') ||
    combined.includes('web-разработчик')
  ) {
    const subTrackId = combined.includes('vue') ? 'vue' : combined.includes('angular') ? 'angular' : 'react';
    return { directionId: 'frontend', subTrackId };
  }

  if (
    combined.includes('qa') ||
    combined.includes('тестиров') ||
    combined.includes('тестирован') ||
    combined.includes('тест-инженер') ||
    combined.includes('quality assurance')
  ) {
    const subTrackId =
      combined.includes('auto') || combined.includes('автомат') || combined.includes('python')
        ? 'auto_qa'
        : 'manual_qa';
    return { directionId: 'qa', subTrackId };
  }

  if (
    combined.includes('devops') ||
    combined.includes('sre') ||
    combined.includes('kubernetes') ||
    combined.includes('docker') ||
    combined.includes('облак') ||
    combined.includes('cloud') ||
    combined.includes('инфраструктур') ||
    combined.includes('системный администратор')
  ) {
    const subTrackId = combined.includes('k8s') || combined.includes('kubernetes') ? 'k8s_iac' : 'cicd_docker';
    return { directionId: 'devops', subTrackId };
  }

  if (
    combined.includes('data science') ||
    combined.includes('data scientist') ||
    combined.includes('ds-') ||
    combined.includes('ml') ||
    combined.includes('llm') ||
    combined.includes('recsys') ||
    combined.includes('машинн') ||
    combined.includes('ai') ||
    combined.includes('аналитик') ||
    combined.includes('data engineer')
  ) {
    const subTrackId =
      combined.includes('ml') ||
      combined.includes('машинн') ||
      combined.includes('data scientist') ||
      combined.includes('ds-') ||
      combined.includes('llm') ||
      combined.includes('recsys')
        ? 'ml'
        : 'analytics';
    return { directionId: 'data_science', subTrackId };
  }

  if (
    combined.includes('android') ||
    combined.includes('ios') ||
    combined.includes('flutter') ||
    combined.includes('мобильн') ||
    combined.includes('mobile')
  ) {
    const subTrackId = combined.includes('ios') ? 'ios' : combined.includes('flutter') ? 'flutter' : 'android';
    return { directionId: 'mobile', subTrackId };
  }

  if (combined.includes('java') || combined.includes('spring')) {
    return { directionId: 'backend', subTrackId: 'java' };
  }

  if (combined.includes('go') || combined.includes('golang')) {
    return { directionId: 'backend', subTrackId: 'golang' };
  }

  if (combined.includes('node') || combined.includes('nest') || combined.includes('express')) {
    return { directionId: 'backend', subTrackId: 'nodejs' };
  }

  return { directionId: 'backend', subTrackId: 'python' };
}

export const COMPANY_OFFICIAL_PORTALS = {
  tbank: 'https://education.tbank.ru/start/',
  kontur: 'https://kontur.ru/education/internship',
  directum: 'https://vk.com/student_directum',
  t1: 'https://career.t1.ru/vacancies/',
  yandex: 'https://yandex.ru/yaintern/',
  ozon: 'https://job.ozon.ru/it/camp/',
  sber: 'https://sbergraduate.ru/sberseasons-moscow/',
  avito: 'https://start.avito.ru/tech',
  vk: 'https://internship.vk.company/vacancy',
};

export function getCompanyKey(companyName = '') {
  const comp = findCompanyByQuery(companyName);
  if (comp) return comp.id;
  const c = companyName.toLowerCase();
  if (c.includes('т-банк') || c.includes('тинькофф') || c.includes('tbank') || c.includes('tinkoff')) return 'tbank';
  if (c.includes('контур') || c.includes('kontur')) return 'kontur';
  if (c.includes('directum') || c.includes('директ')) return 'directum';
  if (c.includes('т1') || c.includes('t1')) return 't1';
  if (c.includes('яндекс') || c.includes('yandex')) return 'yandex';
  if (c.includes('ozon') || c.includes('озон')) return 'ozon';
  if (c.includes('сбер') || c.includes('sber')) return 'sber';
  if (c.includes('авито') || c.includes('avito')) return 'avito';
  if (c.includes('vk') || c.includes('вконтакте')) return 'vk';
  return 'other';
}

export function getDirectVacancyPortalUrl(companyKey, directionId = undefined, fallback = 'https://vk.com/student_directum', subTrackId = undefined) {
  switch (companyKey) {
    case 'avito':
      if (directionId === 'data_science') {
        if (subTrackId === 'analytics') return 'https://start.avito.ru/analysts-internship';
        return 'https://start.avito.ru/datascience-internship';
      }
      return 'https://start.avito.ru/tech';
    case 'tbank':
      if (subTrackId === 'python') return 'https://education.tbank.ru/start/python/';
      if (subTrackId === 'java') return 'https://education.tbank.ru/start/java/';
      if (subTrackId === 'golang' || subTrackId === 'go') return 'https://education.tbank.ru/start/go/';
      if (subTrackId === 'ios') return 'https://education.tbank.ru/start/ios/';
      if (subTrackId === 'android') return 'https://education.tbank.ru/start/android/';
      if (directionId === 'frontend') return 'https://education.tbank.ru/start/frontend/';
      if (directionId === 'data_science') {
        if (subTrackId === 'ml') return 'https://education.tbank.ru/start/ml_engineer/';
        return 'https://education.tbank.ru/start/analyst/';
      }
      if (directionId === 'qa') return 'https://education.tbank.ru/start/quality_engineer/';
      if (directionId === 'devops') return 'https://education.tbank.ru/start/sre_engineer/';
      if (directionId === 'mobile') return 'https://education.tbank.ru/start/android/';
      if (directionId === 'backend') {
        if (subTrackId === 'java') return 'https://education.tbank.ru/start/java/';
        if (subTrackId === 'golang') return 'https://education.tbank.ru/start/go/';
        return 'https://education.tbank.ru/start/python/';
      }
      return 'https://education.tbank.ru/start/';
    case 'kontur':
      return 'https://kontur.ru/education/internship';
    case 'directum':
      return 'https://vk.com/student_directum';
    case 't1':
      return 'https://career.t1.ru/vacancies/';
    case 'yandex':
      if (directionId === 'frontend') return 'https://yandex.ru/yaintern/frontend/';
      if (directionId === 'mobile') return 'https://yandex.ru/yaintern/mobile/';
      if (directionId === 'data_science') return 'https://yandex.ru/yaintern/ml/';
      if (directionId === 'devops') return 'https://yandex.ru/yaintern/devops/';
      if (directionId === 'backend') return 'https://yandex.ru/yaintern/backend/';
      return 'https://yandex.ru/yaintern/';
    case 'ozon':
      if (directionId === 'frontend') return 'https://job.ozon.ru/it/camp/frontend/';
      if (directionId === 'qa') return 'https://job.ozon.ru/it/camp/qa/';
      if (directionId === 'mobile') return 'https://job.ozon.ru/it/camp/mobile/';
      if (directionId === 'backend') return 'https://job.ozon.ru/it/camp/golang/';
      return 'https://job.ozon.ru/it/camp/';
    case 'sber':
      if (directionId === 'backend') return 'https://sbergraduate.ru/sberseasons-moscow/java/';
      if (directionId === 'devops') return 'https://sbergraduate.ru/sberseasons-moscow/devops/';
      if (directionId === 'qa') return 'https://sbergraduate.ru/sberseasons-moscow/qa/';
      if (directionId === 'data_science') return 'https://sbergraduate.ru/sberseasons-moscow/ml/';
      return 'https://sbergraduate.ru/sberseasons-moscow/';
    case 'vk':
      return 'https://internship.vk.company/vacancy';
    default:
      return fallback;
  }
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

export function formatSalary(salaryInput) {
  if (!salaryInput) return 'По договорённости';

  if (typeof salaryInput === 'object') {
    const from = salaryInput.from;
    const to = salaryInput.to;
    const amount = salaryInput.amount ?? salaryInput.value;
    const currency = salaryInput.currency;
    const numFrom =
      typeof from === 'number' && !isNaN(from)
        ? from
        : typeof from === 'string'
        ? parseInt(from.replace(/\D/g, ''), 10)
        : null;
    const numTo =
      typeof to === 'number' && !isNaN(to)
        ? to
        : typeof to === 'string'
        ? parseInt(to.replace(/\D/g, ''), 10)
        : null;
    const numAmount =
      typeof amount === 'number' && !isNaN(amount)
        ? amount
        : typeof amount === 'string'
        ? parseInt(amount.replace(/\D/g, ''), 10)
        : null;

    if (!numFrom && !numTo && !numAmount) return 'По договорённости';
    const currSymbol = !currency || currency === 'RUR' || currency === 'RUB' ? '₽' : currency;
    const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

    if (numFrom && numTo) {
      if (numFrom === numTo) return `${fmt(numFrom)} ${currSymbol}`;
      return `от ${fmt(numFrom)} до ${fmt(numTo)} ${currSymbol}`;
    }
    if (numFrom) return `от ${fmt(numFrom)} ${currSymbol}`;
    if (numTo) return `до ${fmt(numTo)} ${currSymbol}`;
    if (numAmount) return `${fmt(numAmount)} ${currSymbol}`;
    return 'По договорённости';
  }

  const str = String(salaryInput).trim();
  const lower = str.toLowerCase();

  if (
    !str ||
    lower.includes('договор') ||
    lower.includes('оплачив') ||
    lower.includes('не указан') ||
    lower.includes('согласован') ||
    lower.includes('бесплатн') ||
    lower.includes('не оплачив') ||
    lower.includes('undefined') ||
    lower.includes('null')
  ) {
    return 'По договорённости';
  }

  const cleanFmtRegex =
    /^(?:от\s+\d{1,3}(?:\s\d{3})*(?:\s+до\s+\d{1,3}(?:\s\d{3})*)?|до\s+\d{1,3}(?:\s\d{3})*|\d{1,3}(?:\s\d{3})*)\s*₽$/;
  const normalizedSpaces = str.replace(/[\u00A0\s]+/g, ' ');
  if (cleanFmtRegex.test(normalizedSpaces)) {
    return normalizedSpaces;
  }

  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  const rangeMatch = normalizedSpaces.match(
    /(?:от\s*)?(\d+[\d\s]*)(?:\s*(?:тыс|k|к))?\s*(?:до|[-–—])\s*(\d+[\d\s]*)(?:\s*(?:тыс|k|к))?/i
  );
  if (rangeMatch) {
    let n1 = parseInt(rangeMatch[1].replace(/\s/g, ''), 10);
    let n2 = parseInt(rangeMatch[2].replace(/\s/g, ''), 10);
    if (n1 < 500) n1 *= 1000;
    if (n2 < 500) n2 *= 1000;
    if (n1 >= 10000 && n2 >= 10000) {
      if (n1 === n2) return `от ${fmt(n1)} ₽`;
      return `от ${fmt(n1)} до ${fmt(n2)} ₽`;
    }
  }

  const fromMatch = normalizedSpaces.match(/от\s*(\d+[\d\s]*)(?:\s*(?:тыс|k|к))?/i);
  if (fromMatch) {
    let n = parseInt(fromMatch[1].replace(/\s/g, ''), 10);
    if (n < 500) n *= 1000;
    if (n >= 10000) return `от ${fmt(n)} ₽`;
  }

  const toMatch = normalizedSpaces.match(/до\s*(\d+[\d\s]*)(?:\s*(?:тыс|k|к))?/i);
  if (toMatch) {
    let n = parseInt(toMatch[1].replace(/\s/g, ''), 10);
    if (n < 500) n *= 1000;
    if (n >= 10000) return `до ${fmt(n)} ₽`;
  }

  const singleMatch = normalizedSpaces.match(/(\d+[\d\s]*)(?:\s*(?:тыс|k|к))?\s*(?:₽|руб)/i);
  if (singleMatch) {
    let n = parseInt(singleMatch[1].replace(/\s/g, ''), 10);
    if (n < 500) n *= 1000;
    if (n >= 10000) return `${fmt(n)} ₽`;
  }

  return 'По договорённости';
}

export function resolveApplyUrl(rawUrl, companyName = '', sourceChannel = '', directionId = undefined, subTrackId = undefined) {
  const companyKey = getCompanyKey(companyName);
  const directPortal = getDirectVacancyPortalUrl(companyKey, directionId, undefined, subTrackId);

  const hasSpecificPostSource =
    sourceChannel && /^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(sourceChannel.trim());
  const fallbackDirect = hasSpecificPostSource ? sourceChannel.trim() : directPortal;

  if (!rawUrl || typeof rawUrl !== 'string') {
    if (sourceChannel) {
      const trimmedSource = sourceChannel.trim();
      if (/^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(trimmedSource)) {
        return trimmedSource;
      }
    }
    return directPortal;
  }

  const trimmed = rawUrl.trim();
  const lowerUrl = trimmed.toLowerCase();

  // Strictly reject ad click trackers
  if (lowerUrl.includes('adsrv.hh.ru')) {
    return fallbackDirect;
  }

  // 1. Direct Telegram post link
  if (/^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(trimmed)) {
    return trimmed.split('?')[0];
  }
  if (/^t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(trimmed)) {
    return `https://${trimmed.split('?')[0]}`;
  }

  // 2. Relative job board vacancy URLs (/vacancy/<id> for hh, /vacancies/<id> for habr, /vacancies/.../<id> for avito)
  if (/^\/vacancy\/\d+/i.test(trimmed)) {
    return `https://hh.ru${trimmed.split('?')[0]}`;
  }
  if (/^\/vacancies\/\d+/i.test(trimmed)) {
    return `https://career.habr.com${trimmed.split('?')[0]}`;
  }
  if (/^\/vacancies\/[a-zA-Z0-9_-]+\/\d+\/?/i.test(trimmed)) {
    if (companyKey === 'avito' || trimmed.includes('20803') || trimmed.includes('20812') || trimmed.includes('20816')) {
      return fallbackDirect;
    }
    return `https://career.avito.com${trimmed.split('?')[0]}`;
  }

  // 3. Direct job boards with concrete vacancy ID (handles regional subdomains like samara.hh.ru!)
  const hhSubMatch = trimmed.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\/(\d+)/i);
  if (hhSubMatch) {
    return `https://hh.ru/vacancy/${hhSubMatch[1]}`;
  }

  const habrMatch = trimmed.match(/^(?:https?:\/\/)?career\.habr\.com\/vacancies\/(\d+)/i);
  if (habrMatch) {
    return `https://career.habr.com/vacancies/${habrMatch[1]}`;
  }

  const yjMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?youngjunior\.ru\/([^/?#]+\/jobs\/\d+)/i);
  if (yjMatch) {
    return `https://youngjunior.ru/${yjMatch[1]}`;
  }

  const csMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?careerspace\.app\/job\/(\d+)/i);
  if (csMatch) {
    return `https://careerspace.app/job/${csMatch[1]}`;
  }

  const gjMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?geekjob\.ru\/vacancy\/([a-zA-Z0-9]+)/i);
  if (gjMatch) {
    return `https://geekjob.ru/vacancy/${gjMatch[1]}`;
  }

  const gmMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?getmatch\.ru\/vacancies\/(\d+[^?#]*)/i);
  if (gmMatch) {
    return `https://getmatch.ru/vacancies/${gmMatch[1]}`;
  }

  const yaJobMatch = trimmed.match(/^(?:https?:\/\/)?yandex\.ru\/jobs\/vacancies\/([a-zA-Z0-9_-]+)/i);
  if (yaJobMatch) {
    return `https://yandex.ru/jobs/vacancies/${yaJobMatch[1]}`;
  }

  const ozTechMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?ozon\.tech\/vacancies\/([a-zA-Z0-9_-]+)/i);
  if (ozTechMatch) {
    return `https://ozon.tech/vacancies/${ozTechMatch[1]}`;
  }

  const hireHiMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?hirehi\.ru\/([a-z0-9_-]+\/[a-z0-9_-]+)/i);
  if (hireHiMatch) {
    return `https://hirehi.ru/${hireHiMatch[1]}`;
  }

  if (
    /^https?:\/\/career\.t1\.ru\/debut\/internship\/[a-z0-9_-]+/i.test(trimmed) ||
    /^https?:\/\/career\.t1\.ru\/vacancies\/vacancy-detail\?id=\d+/i.test(trimmed) ||
    /^https?:\/\/kontur\.ru\/education\/internship(?:[#/].*)?$/i.test(trimmed)
  ) {
    return trimmed;
  }

  // 4. Shorteners and non-career aggregators
  if (
    trimmed.includes('bit.ly') ||
    trimmed.includes('vk.cc') ||
    trimmed.includes('clck.ru') ||
    trimmed.includes('vc.ru') ||
    trimmed.includes('timepad.ru') ||
    trimmed.includes('youtube.com') ||
    trimmed.includes('digital')
  ) {
    return fallbackDirect;
  }

  // 5. Eliminate generic search and root URLs that dump users into general search
  const lower = trimmed.toLowerCase();
  const isGenericSearchOrRoot =
    lower.includes('?search=') ||
    lower.includes('&search=') ||
    lower.includes('?direction=') ||
    lower.includes('&direction=') ||
    lower.includes('?text=') ||
    lower.includes('/search/') ||
    lower.includes('/vacancies/?') ||
    lower.includes('/vacancies?') ||
    // Avito generic & non-internship pages
    lower === 'https://career.avito.com/' ||
    lower === 'https://career.avito.com' ||
    lower === 'https://avito.ru/' ||
    lower === 'https://avito.ru' ||
    lower === 'https://www.avito.ru/' ||
    lower === 'https://www.avito.ru' ||
    lower === 'https://career.avito.com/vacancies' ||
    lower === 'https://career.avito.com/vacancies/' ||
    lower.includes('career.avito.com/internship') ||
    lower.includes('career.avito.com/students') ||
    lower.includes('career.avito.com/start') ||
    // Stale / senior / regular roles that must NEVER be shown as internships:
    lower.includes('/vacancies/razrabotka/20803') ||
    lower.includes('/vacancies/razrabotka/20812') ||
    lower.includes('/vacancies/analitika-dannykh/20816') ||
    lower.includes('/vacancies/razrabotka/20805') ||
    lower.includes('/vacancies/razrabotka/20808') ||
    // Directum generic & empty vacancy list pages
    lower === 'https://career.directum.ru/' ||
    lower === 'https://career.directum.ru' ||
    lower === 'https://career.directum.ru/vacancy' ||
    lower === 'https://career.directum.ru/vacancy/' ||
    lower.includes('career.directum.ru/vacancy') ||
    lower.includes('lead_product_owner') ||
    lower.includes('business_bevelopment') ||
    lower.includes('rukovoditel_proektov') ||
    lower.includes('inzhener_po_informacionnoj_bezopasnosti') ||
    // Kontur generic
    lower === 'https://kontur.ru/career/' ||
    lower === 'https://kontur.ru/career' ||
    lower === 'https://kontur.ru/career/vacancies' ||
    lower === 'https://kontur.ru/career/vacancies/' ||
    // T1 generic
    lower === 'https://career.t1.ru/' ||
    lower === 'https://career.t1.ru' ||
    lower.includes('t1.ru/school') ||
    // Yandex generic
    lower === 'https://yandex.ru/jobs/' ||
    lower === 'https://yandex.ru/jobs' ||
    lower.includes('yabackend') ||
    // Ozon generic
    lower === 'https://job.ozon.ru/it/' ||
    lower === 'https://job.ozon.ru/it' ||
    lower === 'https://job.ozon.ru/' ||
    lower === 'https://job.ozon.ru' ||
    // Sber generic
    lower === 'https://sbergraduate.ru/' ||
    lower === 'https://sbergraduate.ru' ||
    lower === 'https://sbergraduate.ru/sberseasons-moscow/' ||
    lower === 'https://sbergraduate.ru/sberseasons-moscow' ||
    // Obsolete employer links that must be rerouted to live verified portals
    lower.includes('kontur.ru/career/vacancies/intern-') ||
    /education\.tbank\.ru\/start\/sre\/?$/i.test(lower) ||
    lower.includes('fintech.tbank.ru') ||
    lower.includes('/vacancy/web-developer') ||
    lower.includes('/vacancy/backend-csharp') ||
    lower.includes('/vacancy/qa-engineer') ||
    lower.includes('/vacancies/java-developer') ||
    lower.includes('/vacancies/devops-engineer') ||
    lower.includes('/vacancies/qa-automation') ||
    lower.includes('/internship/web') ||
    lower.includes('/internship/backend') ||
    lower.includes('/internship/qa') ||
    lower.includes('/internship/data') ||
    lower.includes('/internship/mobile') ||
    lower.includes('yandex.ru/jobs/pages/internship') ||
    // T-Bank generic
    lower === 'https://education.tbank.ru' ||
    lower === 'https://education.tbank.ru/' ||
    lower === 'https://education.tbank.ru/start' ||
    lower === 'https://education.tbank.ru/start/' ||
    lower === 'https://fintech.tbank.ru' ||
    lower === 'https://fintech.tbank.ru/' ||
    lower === 'https://fintech.tbank.ru/start' ||
    lower === 'https://fintech.tbank.ru/start/' ||
    lower === 'https://www.tbank.ru/career/it/' ||
    lower === 'https://www.tbank.ru/career/it' ||
    lower === 'https://tbank.ru/career/it/' ||
    lower === 'https://tbank.ru/career/it' ||
    // VK generic
    lower === 'https://internship.vk.company/' ||
    lower === 'https://internship.vk.company' ||
    // HH generic
    lower === 'https://hh.ru' ||
    lower === 'https://hh.ru/' ||
    lower.startsWith('https://hh.ru/search') ||
    // Habr generic
    lower === 'https://career.habr.com' ||
    lower === 'https://career.habr.com/' ||
    lower.startsWith('https://career.habr.com/companies/');

  if (isGenericSearchOrRoot) {
    return fallbackDirect;
  }

  // 6. Bare telegram channel without post number
  if (trimmed.startsWith('@') || /^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/?$/i.test(trimmed)) {
    return fallbackDirect;
  }

  // 7. Direct company vacancy detail page with actual vacancy slug or ID
  if (
    trimmed.includes('/yaintern/') ||
    trimmed.includes('start.avito.ru/') ||
    trimmed.includes('career.t1.ru/vacancies') ||
    trimmed.includes('internship.vk.company/internship') ||
    trimmed.includes('internship.vk.company/vacancy') ||
    trimmed.includes('education.tbank.ru/start/') ||
    trimmed.includes('/camp/') ||
    trimmed.includes('/intern-') ||
    trimmed.includes('/students') ||
    trimmed.includes('/sberseasons-moscow/ml/') ||
    trimmed.includes('/sberseasons-moscow/java/') ||
    trimmed.includes('/sberseasons-moscow/devops/') ||
    trimmed.includes('/sberseasons-moscow/qa/')
  ) {
    return trimmed.startsWith('http') ? trimmed : `https://${trimmed.replace(/^\/+/, '')}`;
  }

  // 8. General absolute vacancy ID pattern (e.g. https://domain.com/vacancies/<category>/<number>/)
  if (/^https?:\/\/[^/]+\/vacancies\/[a-zA-Z0-9_-]+\/\d+\/?/i.test(trimmed)) {
    if (trimmed.includes('20803') || trimmed.includes('20812') || trimmed.includes('20816') || trimmed.includes('avito')) {
      return fallbackDirect;
    }
    return trimmed;
  }

  return fallbackDirect;
}

export const COMPANY_OFFICIAL_CHANNELS = {
  tbank: '@tbank_team',
  kontur: '@KonturTech',
  directum: '@Life_in_Directum',
  t1: '@t1career',
  yandex: '@yandex_intern',
  ozon: '@ozon_tech_career',
  sber: '@sber_careers',
  avito: '@avito_tech',
  vk: '@vk_team',
};

export const AGGREGATOR_TG_HANDLES = new Set([
  'young_june',
  'juno_jobs',
  'yuniorapp',
  'young_intern',
  'jun_jobs',
  'stazhirovki_it',
  'junior_it_jobs',
  'junior_vacancies',
  'careerspace',
  'geekjobs',
  'itjobs_ru',
  'normrabota',
  'myresume_ru',
  'itjobsfeed',
  'yotolabqa',
  'changellenge',
  'alfafuture',
  'alfabank_career',
  'ozon_bank_intern',
  'tbank_education',
  't_tech',
  'young_and_yandex',
  'avitotech',
  'kontur_student',
  'vkjobs',
  'vtb_career',
  'kaspersky_career',
]);

export function parseTelegramSource(rawSource = '', companyName = '') {
  const str = String(rawSource || '').trim();
  const fullPostMatch = str.match(/^(?:https?:\/\/)?t\.me\/([a-zA-Z0-9_]+)\/(\d+)/i);
  if (fullPostMatch) {
    const clean = fullPostMatch[1];
    return {
      channelHandle: `@${clean}`,
      channelUrl: `https://t.me/${clean}`,
      postUrl: `https://t.me/${clean}/${fullPostMatch[2]}`,
      postId: fullPostMatch[2],
    };
  }
  const handlePostMatch = str.match(/^@?([a-zA-Z0-9_]+)\/(\d+)$/);
  if (handlePostMatch) {
    const clean = handlePostMatch[1];
    return {
      channelHandle: `@${clean}`,
      channelUrl: `https://t.me/${clean}`,
      postUrl: `https://t.me/${clean}/${handlePostMatch[2]}`,
      postId: handlePostMatch[2],
    };
  }
  const channelHandle = resolveChannelHandle(rawSource, companyName);
  return {
    channelHandle,
    channelUrl: `https://t.me/${channelHandle.replace(/^@/, '')}`,
  };
}

export function isDirectVacancyUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false;
  if (
    lower.includes('adsrv.hh.ru') ||
    lower.includes('?search=') ||
    lower.includes('/search/') ||
    lower.includes('kontur.ru/career/students') ||
    lower.includes('career.t1.ru/debut/open-school')
  ) {
    return false;
  }

  return (
    /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\/\d+/i.test(trimmed) ||
    /^https?:\/\/career\.habr\.com\/vacancies\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?youngjunior\.ru\/[^/?#]+\/jobs\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?careerspace\.app\/job\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?geekjob\.ru\/vacancy\/[a-zA-Z0-9]+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?getmatch\.ru\/vacancies\/\d+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?ozon\.tech\/vacancies\/[a-zA-Z0-9_-]+/i.test(trimmed) ||
    /^https?:\/\/(?:www\.)?hirehi\.ru\/[a-z0-9_-]+\/[a-z0-9_-]+/i.test(trimmed) ||
    /^https?:\/\/yandex\.ru\/jobs\/vacancies\/[a-zA-Z0-9_-]+/i.test(trimmed) ||
    /^https?:\/\/yandex\.ru\/yaintern\/[a-z_-]+\/?$/i.test(trimmed) ||
    /^https?:\/\/education\.tbank\.ru\/start\/[a-z0-9_-]+\/?$/i.test(trimmed) ||
    /^https?:\/\/career\.t1\.ru\/debut\/internship\/[a-z0-9_-]+/i.test(trimmed) ||
    /^https?:\/\/career\.t1\.ru\/vacancies\/vacancy-detail\?id=\d+/i.test(trimmed) ||
    /^https?:\/\/kontur\.ru\/education\/internship(?:[#/].*)?$/i.test(trimmed) ||
    /^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(trimmed) ||
    /^https?:\/\/career\.avito\.com\/vacancies\/[a-zA-Z0-9_-]+\/\d+/i.test(trimmed) ||
    /^https?:\/\/internship\.vk\.company\/vacancy\/\d+/i.test(trimmed) ||
    /^https?:\/\/career\.directum\.ru\/vacancy\/[a-zA-Z0-9_-]+/i.test(trimmed)
  );
}

export function resolveChannelHandle(channel, companyName = '') {
  const normalizedInput = channel
    ? String(channel).trim().replace(/^(?:https?:\/\/)?t\.me\/([a-zA-Z0-9_]+)\/\d+.*$/i, '@$1').replace(/^@?([a-zA-Z0-9_]+)\/\d+$/, '@$1')
    : undefined;

  if (normalizedInput) {
    const cleanRaw = String(normalizedInput).trim().replace(/^@/, '');
    if (AGGREGATOR_TG_HANDLES.has(cleanRaw.toLowerCase())) {
      return `@${cleanRaw}`;
    }
  }

  const compKey = getCompanyKey(companyName);
  const officialChannel = COMPANY_OFFICIAL_CHANNELS[compKey];

  if (officialChannel) {
    if (!normalizedInput) return officialChannel;

    const clean = String(normalizedInput).trim().replace(/^@/, '');
    const lower = clean.toLowerCase();

    if (compKey === 'tbank' && (lower === 'tbank_start' || lower === 'tinkoff_jobs' || lower === 'tbank_career')) {
      return '@tbank_team';
    }
    if (compKey === 'kontur' && (lower === 'kontur_career' || lower === 'konturtech')) {
      return '@KonturTech';
    }
    if (compKey === 'directum' && (lower === 'directum_career' || lower === 'directum_careers' || lower === 'life_in_directum')) {
      return '@Life_in_Directum';
    }
    if (compKey === 't1' && (lower === 't1_holding' || lower === 't1career')) {
      return '@t1career';
    }
    if (compKey === 'yandex' && (lower === 'yaintern' || lower === 'yandex_jobs' || lower === 'yandex_intern')) {
      return '@yandex_intern';
    }
    if (compKey === 'ozon' && (lower === 'ozontech' || lower === 'ozon_career' || lower === 'ozon_tech_career' || lower === 'ozoncamp')) {
      return '@ozon_tech_career';
    }
    if (compKey === 'sber' && (lower === 'sbercareers' || lower === 'sber_tech' || lower === 'sbergraduate' || lower === 'sber_careers')) {
      return '@sber_careers';
    }
    if (compKey === 'avito' && (lower === 'avito_career' || lower === 'avitocareer' || lower === 'avito_jobs' || lower === 'avito_tech')) {
      return '@avito_tech';
    }
    if (compKey === 'vk' && (lower === 'vkteam' || lower === 'vk_internship' || lower === 'vk_team')) {
      return '@vk_team';
    }

    return officialChannel;
  }

  if (!normalizedInput) return '@IT_start_izh_bot';

  const clean = normalizedInput.trim().replace(/^@/, '');
  const lower = clean.toLowerCase();

  if (lower.includes('.') || lower.includes('/')) {
    return '@IT_start_izh_bot';
  }

  return `@${clean}`;
}

export function isStrictVacancyPost(title = '', text = '') {
  const normTitle = String(title || '').replace(/\bcтаж/gi, 'стаж');
  const normText = String(text || '').replace(/\bcтаж/gi, 'стаж');
  const titleLower = normTitle.toLowerCase();
  const combined = `${normTitle} ${normText}`.toLowerCase();

  // 1. Strict STOP WORDS (PR, news, celebrations, contests, courses, conferences, video clips, outages)
  const stopWords = [
    'девушки в', 'девушек в',
    'подкаст', 'podcast',
    'опрос', 'голосован', 'голосуйте',
    'вебинар', 'митап', 'meetup', 'круглый стол',
    'поздравл', 'с 8 марта', 'с новым годом', 'с праздником',
    'итоги года', 'розыгрыш', 'дарим', 'мерч', 'футболк',
    'статья на хабр', 'vc.ru', 'habr.com/ru/articles',
    'какая ide', 'какую ide',
    'сегодня важный день', 'нужно только рассказать',
    'где-то ходит один', 'отменяет плату',
    'конкурс школьниц', 'школьниц', 'авиация начинается',
    'всего за 10 недель', 'за 10 недель', 'за 3 месяца', 'курс с нуля',
    'записаться на курс', 'скидка на обучение', 'гарантия трудоустройства',
    'первая линия поддержки', 'холодные звонки', 'исходящие звонки',
    'продажа кредитов', 'оформление полисов', 'первичной документации',
    // Events, games, battles, conferences, video clips, spam, and system outages
    'батл для', 'архитектурная игра', 'архитектурный батл', 'батл разработчиков',
    'dotnext', 'highload', 'joker conf', 'holyjs', 'конференц', 'по следам нашей поездки',
    'сделали ролик', 'посмотрите ролик', 'видеоролик', 'прогуляйтесь по конфе',
    'доля доступных файлов', 'доступ к файлам', 'работают все базовые функции диска',
    'сбой в работе', 'восстановление сервиса',
    'научу собирать', 'чат-ботов по шаблону', 'как пазлы', 'заработал 9 000',
    'трафик-менеджер', 'арбитражн', 'рецепты успеха', 'откладываете ли вы деньги',
    'планировки офисов', 'архитектурную документацию', 'яндекс лицей',
    'для школьников', 'школьников', 'олимпиад', 'экскурси', 'лекторий',
    'хакатон', 'день карьеры', 'карьерный марафон', 'карьерный форум',
    'стипенди', 'кружоч', 'составить резюме', 'сопроводительное письмо',
    'инвестиционных кредитов', 'продаж банковских', 'банковских продуктов',
    'представителем', 'контактного центра', 'аудиторских услуг', 'налогового',
    'риск-менеджер', 'бренд-маркетинг', 'расследований мошеннич',
    'стать участником квиза', 'мини-квиз', 'помогает стажёрам', 'меняешь направление',
    'тест на знание синтаксиса', 'doors.close', 'прокачивают скиллы', 'прошёл четырёхдневный',
    'добавить в закладки', 'keynote', 'статьи с хабра', 'лучшие тексты за'
  ];

  for (const stop of stopWords) {
    if (combined.includes(stop)) {
      return false;
    }
  }

  // 2. Non-IT roles in title or specific non-tech title keywords
  const nonItTitles = [
    'продаж', 'продавец', 'кассир', 'ритейл', 'торговый',
    'call-центр', 'колл-центр', 'коллцентр', 'телемаркетинг',
    'саппорт', 'support', 'поддержк', 'выездного сервиса', 'сервисный центр', 'в мастерскую',
    'ремонт техники', 'помощник тестировщика', 'тестировщика техники', 'тестировщик оборудования',
    'специалист по работе с клиентами', 'lead generation', 'лидогенерац',
    'юрист', 'юрисконсульт', 'правовед', 'адвокат', 'судебн', 'комплаенс',
    'бухгалтер', 'экономист', 'аудитор', 'налогов', 'первичк',
    'страхование', 'страхован', 'осаго', 'каско', 'андеррайтер',
    'водитель', 'курьер', 'экспедитор', 'склад', 'кладовщик', 'комплектовщик', 'грузчик',
    'мерчендайзер', 'повар', 'уборщик', 'клининг', 'охрана', 'охранник', 'фасовщик',
    'маркетинг', 'маркетолог', 'таргетолог', 'контекстолог', 'копирайтер', 'smm', 'смм', 'пиар', 'seo', 'видеокреатор',
    'контент-мейкер', 'видеограф', 'журналист', 'медицинский отдел', 'экологи', 'маркировщик',
    'супервайзер', 'оператор ввода',
    'ux/ui', 'ui/ux', 'дизайнер', 'веб-дизайнер', 'графический дизайнер', 'продуктовый дизайнер', 'гейм-дизайнер',
    'партнерств', 'partnerships', 'аккаунт-менеджер',
    'рекрутер', 'recruitment', 'подбор персонала', 'ресёрчер', 'ресечер', 'hr-', 'hr ', 'pr-', 'pr ',
    'администратор', 'офис-менеджер', 'дежурной смены', 'дежурн',
    'модератор', 'модерация', 'фрод-мониторинг', 'фрод', 'антифрод',
    'недвижимост', 'риск-менеджер', 'риск менеджер',
    'менеджер проектов', 'project manager', 'продакт-менеджер', 'product manager', 'scrum-мастер', 'менеджер по запуску',
    'кипиа', 'кип и а', 'инженер-конструктор', '1с', '1c ', 'sap abap',
    'информационной безопасности', 'информационная безопасность', 'инфобез',
    'автономных роботов', 'эксплуатации автономных', 'системы чпу', 'станки чпу'
  ];

  for (const nonIt of nonItTitles) {
    if (titleLower.includes(nonIt)) {
      return false;
    }
  }

  // 3. Reject senior / middle / lead / architect roles unless explicitly an internship / junior
  const isSeniorOrLeadOrMiddle =
    titleLower.includes('старший') ||
    titleLower.includes('senior') ||
    titleLower.includes('сеньор') ||
    titleLower.includes('руководитель') ||
    titleLower.includes('lead') ||
    titleLower.includes('head of') ||
    titleLower.includes('главный инженер') ||
    titleLower.includes('middle') ||
    titleLower.includes('мидл') ||
    titleLower.includes('миддл') ||
    titleLower.includes('ведущий') ||
    titleLower.includes('архитектор') ||
    titleLower.includes('architect');

  const hasExplicitJuniorOrIntern =
    titleLower.includes('стаж') ||
    titleLower.includes('junior') ||
    titleLower.includes('джун') ||
    titleLower.includes('intern') ||
    titleLower.includes('trainee') ||
    titleLower.includes('младш');

  if (isSeniorOrLeadOrMiddle && !hasExplicitJuniorOrIntern) {
    return false;
  }

  // 4. Must indicate IT / engineering direction or technical skills
  const techKeywords = [
    'разработчик', 'разработка', 'разработки', 'developer', 'инженер', 'engineer',
    'программист', 'тестиров', 'тестирование', 'qa', 'devops', 'sre',
    'frontend', 'фронтенд', 'backend', 'бэкенд', 'fullstack',
    'python', 'java', 'c#', '.net', 'golang', 'go', 'react', 'vue', 'angular',
    'javascript', 'typescript', 'sql', 'postgresql', 'docker', 'kubernetes',
    'android', 'ios', 'kotlin', 'swift', 'data science', 'data scientist', 'ds-', 'ds ', 'ml', 'machine learning', 'llm', 'recsys',
    'data analyst', 'аналитик данных', 'продуктовый аналитик', 'системный аналитик',
    'data engineer', 'инженер данных', 'flutter', 'nlp', 'prompt',
    'цифровизац', 'ботов', 'виртуальных ассистентов', 'цифровых валют'
  ];
  if (!techKeywords.some((k) => combined.includes(k))) return false;

  // 5. Must indicate trainee / junior / internship program
  const roleKeywords = [
    'стаж', 'стажировк', 'стажер-', 'стажёр-', 'intern', 'trainee',
    'junior', 'джуниор', 'джун', 'младш',
    'bootcamp', 'буткемп', 'разработчика интерфейсов',
    'открытая школа', 'школа разработк', 'контур.старт', 'контур старт',
    'ozon camp', 'sberseasons', 'авито старт', 'avito start', 'young con',
    'для студентов', 'студенческая практика', 'практикант'
  ];
  if (!roleKeywords.some((k) => combined.includes(k))) return false;

  return true;
}

export function isVacancyActive(item) {
  if (!item) return false;
  if (item.isActive === false || item.is_active === false) return false;
  const statusLower = (item.status || '').toLowerCase();
  if (
    statusLower === 'closed' ||
    statusLower === 'archived' ||
    statusLower === 'expired' ||
    statusLower === 'inactive'
  ) {
    return false;
  }

  const exp = item.expiresAt || item.expires_at;
  if (exp) {
    const expTime = new Date(exp).getTime();
    if (!isNaN(expTime) && expTime < Date.now()) return false;
  }

  const url = (item.applyUrl || item.source_url || item.url || '').toLowerCase();
  const title = (item.title || '').toLowerCase();
  const desc = (item.description || '').toLowerCase();
  const combinedText = `${title} ${desc}`;

  if (
    combinedText.includes('вакансия закрыта') ||
    combinedText.includes('в архиве') ||
    combinedText.includes('в архив') ||
    combinedText.includes('архивн') ||
    combinedText.includes('набор закрыт') ||
    combinedText.includes('набор завершен') ||
    combinedText.includes('набор завершён') ||
    combinedText.includes('прием заявок окончен') ||
    combinedText.includes('приём заявок окончен')
  ) {
    return false;
  }

  if (
    url.includes('/vacancies/razrabotka/20803') ||
    url.includes('/vacancies/razrabotka/20812') ||
    url.includes('/vacancies/analitika-dannykh/20816') ||
    url.includes('/vacancies/razrabotka/20805') ||
    url.includes('/vacancies/razrabotka/20808')
  ) {
    return false;
  }

  const compLower = (item.company || '').toLowerCase();
  // Kontur broken students link is still blocked, while live /education/internship is allowed when active
  if (url.includes('kontur.ru/career/students')) {
    return false;
  }
  if ((compLower.includes('контур') || compLower.includes('kontur')) && url.includes('kontur.ru/career/') && item.isActive !== true) {
    return false;
  }
  if (compLower.includes('directum') || compLower.includes('директум')) {
    if (
      title.includes('frontend') ||
      title.includes('веб-разработчик') ||
      title.includes('web-разработчик') ||
      url.includes('career.directum.ru/vacancy') ||
      url.includes('lead_product_owner')
    ) {
      if (item.isActive !== true) {
        return false;
      }
    }
  }

  const isAggregator = (item.id || '').startsWith('hh-') || url.includes('hh.ru');
  if (isAggregator) {
    const KNOWN_CLOSED_HH_IDS = [
      '139656665', '139621206', '138386223', '139486039', '138439076',
      '138762873', '139548242', '136870562', '139408637', '139265845',
      '139081220', '138848517', '136870560', '139350426', '138896406',
      '138600055', '138000233', '138843300', '139311364', '138103037',
      '137690459', '138120436', '138892012', '137608896', '138187404',
      '138543206', '138490688', '138745106', '138741112', '138722040'
    ];
    if (
      KNOWN_CLOSED_HH_IDS.some(
        (closedId) => url.includes(closedId) || (item.id || '').includes(closedId)
      )
    ) {
      return false;
    }

    const pub = item.publishedAt || item.published_at;
    if (pub) {
      const pubTime = new Date(pub).getTime();
      if (!isNaN(pubTime)) {
        const ageMs = Date.now() - pubTime;
        const maxAgeMs = 45 * 24 * 60 * 60 * 1000;
        if (ageMs > maxAgeMs) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Parse company and clean title from a digest vacancy anchor string such as:
 * "Стажер разработчик (Python) в МТС" or "QA Manual Trainee (Andersen)"
 */
function extractTitleAndCompany(anchorText, fallbackCompany = 'IT-Компания') {
  let cleanText = String(anchorText || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

  // Pattern 1: "... в Компания" or "... в ООО Компания" or "... в TG @channel"
  const inMatch = cleanText.match(/^(.+?)\s+в\s+([^,]+?)$/i);
  if (inMatch && inMatch[1].length >= 4 && inMatch[2].length >= 2) {
    let comp = inMatch[2].trim();
    if (/^tg\s*@/i.test(comp)) {
      comp = comp.replace(/^tg\s*/i, '');
    }
    return { title: inMatch[1].trim(), company: comp };
  }

  // Pattern 2: "... / Компания"
  const slashMatch = cleanText.match(/^(.+?)\s+\/\s+([^/]{2,40})$/);
  if (slashMatch && slashMatch[1].length >= 6) {
    return { title: slashMatch[1].trim(), company: slashMatch[2].trim() };
  }

  return { title: cleanText, company: fallbackCompany };
}

/**
 * Normalizes a direct job link extracted from a post or website.
 * Rejects tracking/invite/ad links (adsrv.hh.ru, t.me/+, sofi-assistant, etc.).
 */
function normalizeDirectJobHref(rawHref) {
  if (!rawHref) return null;
  const href = rawHref.replace(/&amp;/g, '&').trim();
  const lower = href.toLowerCase();

  if (
    lower.includes('adsrv.hh.ru') ||
    lower.includes('t.me/+') ||
    lower.includes('t.me/ads') ||
    lower.includes('sofi-assistant') ||
    lower.includes('anketolog') ||
    lower.includes('l.mts.ru') ||
    lower.includes('vc.ru') ||
    lower.includes('habr.com/ru/articles')
  ) {
    return null;
  }

  const hhM = href.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\/(\d+)/i);
  if (hhM) return `https://hh.ru/vacancy/${hhM[1]}`;

  const habrM = href.match(/^(?:https?:\/\/)?career\.habr\.com\/vacancies\/(\d+)/i);
  if (habrM) return `https://career.habr.com/vacancies/${habrM[1]}`;

  const yjM = href.match(/^(?:https?:\/\/)?(?:www\.)?youngjunior\.ru\/([^/?#]+\/jobs\/\d+)/i);
  if (yjM) return `https://youngjunior.ru/${yjM[1]}`;

  const csM = href.match(/^(?:https?:\/\/)?(?:www\.)?careerspace\.app\/job\/(\d+)/i);
  if (csM) return `https://careerspace.app/job/${csM[1]}`;

  const gjM = href.match(/^(?:https?:\/\/)?(?:www\.)?geekjob\.ru\/vacancy\/([a-zA-Z0-9]+)/i);
  if (gjM) return `https://geekjob.ru/vacancy/${gjM[1]}`;

  const gmM = href.match(/^(?:https?:\/\/)?(?:www\.)?getmatch\.ru\/vacancies\/(\d+[^?#]*)/i);
  if (gmM) return `https://getmatch.ru/vacancies/${gmM[1]}`;

  const yaJobMatch = href.match(/^(?:https?:\/\/)?yandex\.ru\/jobs\/vacancies\/([a-zA-Z0-9_-]+)/i);
  if (yaJobMatch) return `https://yandex.ru/jobs/vacancies/${yaJobMatch[1]}`;

  const ozTechMatch = href.match(/^(?:https?:\/\/)?(?:www\.)?ozon\.tech\/vacancies\/([a-zA-Z0-9_-]+)/i);
  if (ozTechMatch) return `https://ozon.tech/vacancies/${ozTechMatch[1]}`;

  const hireHiMatch = href.match(/^(?:https?:\/\/)?(?:www\.)?hirehi\.ru\/([a-z0-9_-]+\/[a-z0-9_-]+)/i);
  if (hireHiMatch) return `https://hirehi.ru/${hireHiMatch[1]}`;

  const avM = href.match(/^(?:https?:\/\/)?career\.avito\.com\/vacancies\/([a-zA-Z0-9_-]+\/\d+)/i);
  if (avM && !avM[1].includes('20803') && !avM[1].includes('20812') && !avM[1].includes('20816')) {
    return `https://career.avito.com/vacancies/${avM[1]}/`;
  }

  return null;
}

function getNextJan31Iso() {
  const now = new Date();
  let year = now.getFullYear();
  let candidate = new Date(Date.UTC(year, 0, 31, 12, 0, 0));
  if (candidate.getTime() < now.getTime() - 86400000) {
    year += 1;
    candidate = new Date(Date.UTC(year, 0, 31, 12, 0, 0));
  }
  return candidate.toISOString();
}

function detectDeadlineFromText(text = '', publishedAt = null) {
  const norm = String(text || '').replace(/&nbsp;/g, ' ').toLowerCase();
  const m = norm.match(
    /(?:с\s+\d{1,2}\s+по|при[её]м\s+заявок(?:\s+открыт)?\s+(?:с\s+\d{1,2}\s+по|до)|набор\s+до|дедлайн\s+до|заполните\s+форму(?:\s+ниже)?\s+до|пода(?:ть|йте)\s+заявк[уи]\s+до|жд[её]м\s+(?:твою\s+)?заявк[уи]\s+до|до|по)\s+(\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря))/i
  );
  if (m) {
    const MONTHS = {
      января: 0, февраля: 1, марта: 2, апреля: 3, мая: 4, июня: 5,
      июля: 6, августа: 7, сентября: 8, октября: 9, ноября: 10, декабря: 11,
    };
    const parts = m[1].trim().split(/\s+/);
    const day = parseInt(parts[0], 10);
    const month = MONTHS[parts[1]];
    if (!isNaN(day) && month !== undefined) {
      const pubDate = publishedAt ? new Date(publishedAt) : new Date();
      const baseDate = isNaN(pubDate.getTime()) ? new Date() : pubDate;
      let year = baseDate.getFullYear();
      if (baseDate.getMonth() - month > 6) {
        year += 1;
      } else if (month - baseDate.getMonth() > 6) {
        year -= 1;
      }
      const candidate = new Date(Date.UTC(year, month, day, 12, 0, 0));
      const isExpired = candidate.getTime() < Date.now() - 86400000;
      const deadlineText = `до ${day} ${parts[1]}`;
      return {
        isExpired,
        recruitmentType: 'scheduled',
        applicationDeadline: deadlineText,
        deadlineNote: `Приём заявок ${deadlineText}`,
        expiresAt: candidate.toISOString(),
      };
    }
  }
  return {
    isExpired: false,
    recruitmentType: 'constant',
    applicationDeadline: 'Круглый год',
    deadlineNote: 'Постоянный круглогодичный набор',
  };
}

export function normalizeKnownCompanyName(rawCompany, fallback = 'IT-Компания') {
  let c = String(rawCompany || '')
    .replace(/,\s*работа в it\b.*$/i, '')
    .replace(/["«»]/g, '')
    .replace(/^(?:ООО|АО|ПАО|ЗАО)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!c) return fallback;
  const compObj = findCompanyByQuery(c);
  if (compObj) return compObj.name;
  const low = c.toLowerCase();
  if (low.includes('альфа-банк') || low.includes('альфа банк') || low === 'альфа' || low === 'альфе') return 'Альфа-Банк';
  if (low.includes('ozon банк') || low.includes('озон банк')) return 'Ozon Банк';
  if (low.includes('втб')) return 'ВТБ';
  if (low.includes('касперск') || low.includes('kaspersky')) return 'Лаборатория Касперского';
  if (low.includes('мтс')) return 'МТС';
  if (low === 'х5' || low === 'x5' || low.includes('x5 tech')) return 'X5 Tech';
  return c;
}

const BOT_TRACK_DISPLAY = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  python: 'Python',
  nodejs: 'Node.js',
  golang: 'Go',
  java: 'Java',
  auto_qa: 'Auto QA',
  manual_qa: 'Manual QA',
  cicd_docker: 'Docker / CI/CD',
  k8s_iac: 'Kubernetes',
  analytics: 'Аналитика',
  ml: 'ML / AI',
  android: 'Android',
  ios: 'iOS',
  flutter: 'Flutter',
};

function buildCleanVacancyTags(company = '', subTrackId = 'python', text = '') {
  const result = [];
  const seen = new Set();
  const compLow = String(company || '').toLowerCase();

  const addTag = (raw) => {
    const val = String(raw || '').trim();
    const low = val.toLowerCase();
    if (!val || seen.has(low)) return;
    if (['telegram', 'телеграм', 'тг', 'tg', 'стажировка'].includes(low)) return;
    if (compLow && compLow.includes(low)) return;
    seen.add(low);
    result.push(val);
  };

  addTag(BOT_TRACK_DISPLAY[subTrackId] || subTrackId);

  const combined = String(text || '').toLowerCase();
  const stackHints = [
    [/typescript|\bts\b/i, 'TypeScript'],
    [/javascript|\bjs\b/i, 'JavaScript'],
    [/\breact\b/i, 'React'],
    [/\bvue\b/i, 'Vue'],
    [/\bangular\b/i, 'Angular'],
    [/\bpython\b/i, 'Python'],
    [/\bfastapi\b/i, 'FastAPI'],
    [/\bdjango\b/i, 'Django'],
    [/\bpostgresql\b|\bpostgres\b/i, 'PostgreSQL'],
    [/\bsql\b/i, 'SQL'],
    [/\bdocker\b/i, 'Docker'],
    [/\bkubernetes\b|\bk8s\b/i, 'Kubernetes'],
    [/\bgolang\b/i, 'Go'],
    [/\bjava\b/i, 'Java'],
    [/\bspring\b/i, 'Spring'],
    [/\bkotlin\b/i, 'Kotlin'],
    [/\bswift\b/i, 'Swift'],
    [/\bflutter\b/i, 'Flutter'],
    [/\bpytorch\b/i, 'PyTorch'],
    [/\bplaywright\b/i, 'Playwright'],
  ];
  for (const [re, label] of stackHints) {
    if (re.test(combined)) addTag(label);
    if (result.length >= 4) break;
  }

  return result;
}

export function normalizeVacancyTitle(rawTitle = '', contextText = '', _company = '') {
  if (!rawTitle) return '';

  let cleaned = String(rawTitle)
    .replace(/\bcтаж/gi, 'стаж')
    .replace(/\bbitrix\b/gi, 'Bitrix')
    .replace(/\s+/g, ' ')
    .trim();

  const lower = cleaned.toLowerCase();
  const ctxLower = String(contextText || '').toLowerCase();

  if (/пишешь на javascript.*разработчика интерфейсов/.test(lower) || (/разработчика интерфейсов/.test(lower) && lower.includes('приходи'))) {
    return 'Стажёр Frontend-разработчик';
  }
  if (/от стаж[её]ра до мидл\s*ds/.test(lower) || /новый набор на data science bootcamp/.test(lower)) {
    return 'Стажёр Data Scientist';
  }
  if (/стаж[её]р.*инженер по автоматизации тестирования.*qa auto/.test(lower)) {
    return 'Стажёр QA Automation Engineer (Python / API)';
  }
  if (/^стаж[её]р[-\s]+nlp\b/i.test(cleaned)) {
    return 'Стажёр NLP / ML-инженер';
  }
  if (/^стаж[её]р\s+в\s+отдел\s+разработки\s+и\s+развития\s+корпоративных\s+карт/i.test(cleaned)) {
    return 'Стажёр-разработчик';
  }
  if (/^стаж[её]р[-\s]+аналитик\s+в\s+офис\s+цифровизации/i.test(cleaned)) {
    return 'Стажёр-аналитик';
  }
  if (/^стаж[её]р\s+в\s+дирекцию\s+развития\s+ботов/i.test(cleaned)) {
    return 'Стажёр-разработчик ботов и ИИ';
  }

  if (/[?]/.test(cleaned) || /^(?:открываем|открыли|новый|приходи|ищем)\s+(?:набор|на стажировк)/i.test(lower)) {
    const scope = `${lower} ${ctxLower}`;
    if (/(?:frontend|фронтенд|интерфейс|react|vue|angular|javascript)/i.test(scope)) return 'Стажёр Frontend-разработчик';
    if (/(?:data scien|ml|nlp|machine learning)/i.test(scope)) return 'Стажёр Data Scientist';
    if (/(?:аналитик|analyst)/i.test(scope)) return 'Стажёр-аналитик';
    if (/(?:qa|тестиров)/i.test(scope)) return 'Стажёр QA-инженер';
    if (/(?:devops|sre)/i.test(scope)) return 'Стажёр DevOps / SRE';
    if (/(?:android|ios|flutter|мобильн|mobile)/i.test(scope)) return 'Стажёр Mobile-разработчик';
    if (/(?:backend|бэкенд|python|java|golang|разработчик)/i.test(scope)) return 'Стажёр Backend-разработчик';
  }

  cleaned = cleaned.replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
  cleaned = cleaned
    .replace(
      /(?:,\s*|\s+[—–-]\s+)(?:служба|департамент|отдел|управление|дирекция|команда|центр|направление|блок|офис|группа|сектор|лаборатория|трайб|кластер|подразделение|работа в it|ozon\s*bank|ozon\s*банк|ozon\s*tech|т-банк|яндекс|сбер|авито|мтс|vk|контур|directum)(?:\s+.*|$)/gi,
      ''
    )
    .trim();

  cleaned = cleaned
    .replace(/\s+в\s+(?:департамент|отдел|офис|дирекцию|управление|службу|команду|центр)(?:\s+.*|$)/gi, '')
    .trim();

  cleaned = cleaned
    .replace(
      /\s*\([^)]*(?:офис|команд|центр|департамент|служба|отдел|дирекц|трайб|кластер|подразделен|новосибирск|брянск|москва|спб|екатеринбург|контур|т-банк|тинькофф|ozon|т1|сбер|sber|avito|авито|vk|яндекс|yandex|directum|директум|стажировка т1)[^)]*\)/gi,
      ''
    )
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim();

  cleaned = cleaned
    .replace(/(^|\s)стажер(\s|$|-)/g, '$1стажёр$2')
    .replace(/(^|\s)Стажер(\s|$|-)/g, '$1Стажёр$2')
    .replace(/Младший Аналитик(?=\s|$)/g, 'Младший аналитик')
    .replace(/[,:;\-–—\s]+$/g, '')
    .trim();

  if (cleaned) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return cleaned || rawTitle;
}

/**
 * Parse public Telegram channel web preview (https://t.me/s/<channel>)
 * Supports BOTH digest posts (multiple vacancy anchors inside one post) AND single vacancy posts,
 * including official company channels with shortlinks and Changellenge.
 */
export async function parseChannelPosts(channelHandle, companyInfo) {
  try {
    const cleanHandle = channelHandle.replace(/^@/, '');
    const isOfficialChannel = Boolean(companyInfo?.id && companyInfo.id !== 'aggregator');
    const maxPages = isOfficialChannel ? 2 : 1;
    const maxAgeMs = 45 * 24 * 60 * 60 * 1000;
    const allPostBlocks = [];
    let nextUrl = `https://t.me/s/${cleanHandle}`;

    for (let page = 0; page < maxPages && nextUrl; page++) {
      let res;
      try {
        res = await fetch(nextUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ru,en;q=0.9',
          },
          signal: AbortSignal.timeout(9000),
        });
      } catch (fetchErr) {
        if (String(fetchErr?.message || '').toLowerCase().includes('abort') || String(fetchErr?.message || '').toLowerCase().includes('timeout')) {
          await new Promise((r) => setTimeout(r, 400));
          res = await fetch(nextUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'ru,en;q=0.9',
            },
            signal: AbortSignal.timeout(10000),
          });
        } else {
          throw fetchErr;
        }
      }

      if (!res.ok) break;
      const html = await res.text();
      if (!html.includes('data-post=')) break;

      const pageBlocks = html.split(/<div class="tgme_widget_message\b/i).slice(1);
      if (pageBlocks.length === 0) break;
      allPostBlocks.push(...pageBlocks);

      let minPostId = Infinity;
      let oldestPubTime = Infinity;
      for (const blk of pageBlocks) {
        const slugM = blk.match(/data-post="([^"]+)"/);
        const idNum = parseInt(slugM?.[1]?.split('/')[1] || '0', 10);
        if (idNum > 0 && idNum < minPostId) minPostId = idNum;
        const dtM = blk.match(/<time datetime="([^"]+)"/);
        if (dtM) {
          const t = new Date(dtM[1]).getTime();
          if (!isNaN(t) && t < oldestPubTime) oldestPubTime = t;
        }
      }

      if (isOfficialChannel && isFinite(minPostId) && minPostId > 1 && Date.now() - oldestPubTime < 35 * 86400000) {
        nextUrl = `https://t.me/s/${cleanHandle}?before=${minPostId}`;
      } else {
        nextUrl = null;
      }
    }

    if (allPostBlocks.length === 0) return [];

    const posts = [];
    const seenSlugs = new Set();

    for (const block of allPostBlocks) {
      const postSlugMatch = block.match(/data-post="([^"]+)"/);
      const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
      const timeMatch = block.match(/<time datetime="([^"]+)"/);

      if (!postSlugMatch || !textMatch) continue;

      const postSlug = postSlugMatch[1];
      if (seenSlugs.has(postSlug)) continue;
      seenSlugs.add(postSlug);

      const postIdNum = postSlug.split('/')[1] || String(posts.length);
      const publishedAt = timeMatch ? timeMatch[1] : new Date().toISOString();

      // Skip posts older than 45 days to guarantee freshness
      const pubTime = new Date(publishedAt).getTime();
      if (!isNaN(pubTime) && Date.now() - pubTime > maxAgeMs) {
        continue;
      }

      const rawHtmlText = textMatch[1];
      const text = rawHtmlText
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#33;/g, '!')
        .replace(/&#39;/g, "'")
        .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
        .trim();

      const textLower = text.toLowerCase();
      const postUrl = `https://t.me/${postSlug}`;
      const deadlineMeta = detectDeadlineFromText(text, publishedAt);
      if (deadlineMeta.isExpired) continue;
      const { isExpired: _ignoredExpired, ...cleanDeadlineMeta } = deadlineMeta;

      // Collect ALL concrete job board anchors inside this post
      const anchorMatches = [...rawHtmlText.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
      const directJobAnchors = [];
      const namedVacancyAnchors = [];
      const genericCtaWords = [
        'подробнее', 'откликнуться', 'подать заявку', 'читать', 'сайт', 'канал',
        'вконтакте', 'max', 'регистрацию', 'выбрать стажировку', 'проверенные вакансии',
        'зарегистрироваться', 'на сайте'
      ];

      for (const m of anchorMatches) {
        const rawHref = m[1].replace(/&amp;/g, '&').trim();
        const anchorText = m[2]
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&#33;/g, '!')
          .replace(/&#39;/g, "'")
          .replace(/\s+/g, ' ')
          .trim();

        const directUrl = normalizeDirectJobHref(rawHref);
        if (directUrl) {
          directJobAnchors.push({ url: directUrl, text: anchorText });
          continue;
        }

        // Collect named vacancy links in official company channels & changellenge (shortlinks / internal portals)
        const postLooksLikeVacancies = /(стажир|стаж[её]р|ваканс|отклик|резюме|junior|intern|trainee)/i.test(textLower);
        if (
          postLooksLikeVacancies &&
          (isOfficialChannel || cleanHandle.toLowerCase() === 'changellenge') &&
          /^https?:\/\//i.test(rawHref) &&
          !rawHref.includes('?q=') &&
          !rawHref.includes('t.me/addlist') &&
          !/(habr\.com\/ru\/|youtube\.com|youtu\.be|vkvideo\.ru|\/articles\/|\/blog\/)/i.test(rawHref) &&
          !rawHref.toLowerCase().includes(`t.me/${cleanHandle.toLowerCase()}`) &&
          anchorText.length >= 10 &&
          anchorText.length <= 130 &&
          !anchorText.startsWith('@')
        ) {
          const aLow = anchorText.toLowerCase().replace(/\bcтаж/g, 'стаж');
          if (
            !genericCtaWords.some((cta) => aLow === cta) &&
            /(стаж[её]р|junior|intern|trainee|младш|разработчик|аналитик|тестировщик|qa|devops|data scientist|ds-|llm|recsys|ml|nlp|инженер)/i.test(aLow)
          ) {
            namedVacancyAnchors.push({ url: rawHref, text: anchorText });
          }
        }
      }

      // A) DIGEST POST: 2+ direct job board vacancy links in a single message
      if (directJobAnchors.length >= 2) {
        let digestFormat = 'Удаленно';
        if (textLower.includes('в офис')) digestFormat = 'Офис';
        else if (textLower.includes('гибрид')) digestFormat = 'Гибрид';

        let digestLocation = 'Москва / Удаленно';
        if (digestFormat === 'Удаленно') digestLocation = 'Удаленно';

        for (const anchor of directJobAnchors) {
          if (!anchor.text || anchor.text.toLowerCase().includes('откликнуться')) continue;

          const { title: parsedTitle, company: parsedCompany } = extractTitleAndCompany(anchor.text, companyInfo.name || 'IT-Компания');
          const compObj = findCompanyByQuery(parsedCompany);
          const companyName = compObj ? compObj.name : normalizeKnownCompanyName(parsedCompany);
          const companyId = compObj ? compObj.id : (companyInfo.id || 'aggregator');
          const cleanTitle = normalizeVacancyTitle(
            parsedTitle.length > 75 ? parsedTitle.slice(0, 72) + '...' : parsedTitle,
            anchor.text,
            companyName
          );

          // Inject "стажер" context from digest heading if title itself doesn't explicitly say junior/intern
          const contextText = `стажер junior ${digestFormat} ${anchor.text}`;
          if (!isStrictVacancyPost(cleanTitle, contextText)) continue;

          const { directionId, subTrackId } = detectVacancyTrack(cleanTitle, contextText);
          const urlSlugId = anchor.url.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

          posts.push({
            id: `tg-${urlSlugId}`,
            companyId,
            company: companyName,
            title: cleanTitle,
            salary: 'По договорённости',
            format: digestFormat,
            location: digestLocation,
            channel: '@' + cleanHandle,
            sourceChannel: '@' + cleanHandle,
            directionId,
            subTrackId,
            url: anchor.url,
            applyUrl: anchor.url,
            postUrl,
            sourcePostUrl: postUrl,
            publishedAt,
            description: `Вакансия из Telegram-канала @${cleanHandle}: ${cleanTitle} (${companyName}).`,
            tags: buildCleanVacancyTags(companyName, subTrackId, anchor.text),
            sourceType: 'telegram',
            ...cleanDeadlineMeta,
            isActive: true,
          });
        }
        continue;
      }

      // A2) OFFICIAL DIGEST POST / CHANGELLENGE: 2+ named vacancy anchors with shortlinks -> link straight to Telegram post
      if (namedVacancyAnchors.length >= 2) {
        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        let anchorIdx = 0;

        for (const anchor of namedVacancyAnchors) {
          const cleanAnchorTitle = anchor.text
            .replace(/^[^\p{L}\p{N}]+/u, '')
            .replace(/\bcтаж/gi, 'стаж')
            .replace(/\s+/g, ' ')
            .trim();
          const { title: rawParsedTitle, company: parsedComp } = isOfficialChannel
            ? { title: cleanAnchorTitle, company: companyInfo.name }
            : extractTitleAndCompany(cleanAnchorTitle, 'IT-Компания');

          const capitalizedTitle = rawParsedTitle
            ? rawParsedTitle.charAt(0).toUpperCase() + rawParsedTitle.slice(1)
            : cleanAnchorTitle;
          const cleanTitle = capitalizedTitle.length > 78 ? capitalizedTitle.slice(0, 75) + '...' : capitalizedTitle;

          // Isolate ONLY this item's lines without bleeding into the next vacancy anchor
          const probe = cleanAnchorTitle.slice(0, 22).toLowerCase();
          const startLineIdx = lines.findIndex((l) => l.toLowerCase().includes(probe));
          const otherAnchorProbes = namedVacancyAnchors
            .filter((a) => a !== anchor)
            .map((a) => a.text.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim().slice(0, 18).toLowerCase())
            .filter(Boolean);

          const itemContextLines = [];
          if (startLineIdx >= 0) {
            itemContextLines.push(lines[startLineIdx]);
            for (let li = startLineIdx + 1; li < Math.min(lines.length, startLineIdx + 4); li++) {
              const lineLow = lines[li].toLowerCase();
              if (lineLow.includes('➖') || otherAnchorProbes.some((p) => lineLow.includes(p))) break;
              itemContextLines.push(lines[li]);
            }
          } else {
            itemContextLines.push(cleanTitle);
          }

          const itemContext = itemContextLines.join(' ');
          const itemContextLower = itemContext.toLowerCase();

          // Check strictly using isolated item context (do not inject fake "стажер" on general news/tech lists)
          if (!isStrictVacancyPost(cleanTitle, `${cleanTitle} ${itemContext}`)) continue;

          const { directionId, subTrackId } = detectVacancyTrack(cleanTitle, itemContext);
          const companyName = isOfficialChannel
            ? companyInfo.name
            : normalizeKnownCompanyName(parsedComp, 'IT-Компания');
          const compObj = findCompanyByQuery(companyName);
          const companyId = isOfficialChannel ? companyInfo.id : (compObj ? compObj.id : 'aggregator');

          let itemFormat = 'Удаленно';
          if (itemContextLower.includes('гибрид')) itemFormat = 'Гибрид';
          else if (itemContextLower.includes('офис') && !itemContextLower.includes('удаленно') && !itemContextLower.includes('удалённо')) {
            itemFormat = 'Офис';
          }

          let itemLocation = 'Москва / Удаленно';
          if (itemFormat === 'Удаленно' && !itemContextLower.includes('москва')) itemLocation = 'Удаленно';
          else if (itemContextLower.includes('санкт-петербург') || itemContextLower.includes('спб')) itemLocation = 'Санкт-Петербург';
          else if (itemContextLower.includes('рязан')) itemLocation = 'Рязань';
          else if (itemContextLower.includes('москва')) itemLocation = itemFormat === 'Удаленно' ? 'Москва / Удаленно' : 'Москва';

          const cleanSnippet = itemContextLines
            .slice(1)
            .filter((l) => !/^([🍒▶️⏺️🔥⚡️💼❤️💰5️⃣❣️]|[-—])/.test(l))
            .join(' ')
            .trim();

          posts.push({
            id: `tg-${cleanHandle.toLowerCase()}-${postIdNum}-${anchorIdx++}`,
            companyId,
            company: companyName,
            title: normalizeVacancyTitle(cleanTitle, itemContext, companyName),
            salary: 'По договорённости',
            format: itemFormat,
            location: itemLocation,
            channel: '@' + cleanHandle,
            sourceChannel: '@' + cleanHandle,
            directionId,
            subTrackId,
            url: postUrl,
            applyUrl: postUrl,
            postUrl,
            sourcePostUrl: postUrl,
            publishedAt,
            description: cleanSnippet
              ? `${cleanSnippet.slice(0, 260)} (Официальный пост @${cleanHandle})`
              : `Открытая стажировка/вакансия ${companyName} из Telegram-канала @${cleanHandle}.`,
            tags: buildCleanVacancyTags(companyName, subTrackId, itemContext),
            sourceType: 'telegram',
            ...cleanDeadlineMeta,
            isActive: true,
          });
        }
        continue;
      }

      // B) SINGLE VACANCY POST: 0 or 1 external job link
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      let firstLine = (lines[0] || '').replace(/^[^\p{L}\p{N}#]+/u, '').replace(/[!]+$/, '').trim();
      let isLinkOnlyPost = false;

      // For structured single cards starting with `#вакансия ...`, look for `Вакансия: ...`
      const structuredTitleLine = lines.find((l) => /^вакансия\s*:/i.test(l));
      if (structuredTitleLine) {
        firstLine = structuredTitleLine.replace(/^вакансия\s*:/i, '').trim();
      } else if (/^https?:\/\//i.test(firstLine) && directJobAnchors[0]?.url) {
        const nonUrlLine = lines.find((l) => !/^https?:\/\//i.test(l) && !l.startsWith('#'));
        if (nonUrlLine) {
          firstLine = nonUrlLine.replace(/^[^\p{L}\p{N}]+/u, '').trim();
        } else if (
          directJobAnchors[0].url.includes('ozon.tech/vacancies/') ||
          directJobAnchors[0].url.includes('hh.ru/vacancy/') ||
          directJobAnchors[0].url.includes('hirehi.ru/')
        ) {
          // Link-only post (e.g. @jun_jobs); verifyVacancyUrlLive will fetch the real title/company!
          isLinkOnlyPost = true;
          firstLine = directJobAnchors[0].url.includes('ozon.tech')
            ? 'Стажёр / Junior разработчик в Ozon Tech'
            : 'Junior / Стажёр IT-разработчик';
        }
      } else if (firstLine.startsWith('#') && lines[1]) {
        const l1 = lines[1].replace(/^[^\p{L}\p{N}]+/u, '').trim();
        const l2 = lines[2] ? lines[2].replace(/^[^\p{L}\p{N}]+/u, '').trim() : '';
        const roleRe = /(стаж|intern|junior|trainee|младш|разработчик|developer|инженер|engineer|аналитик|analyst|тестиров|qa|devops|data\s*scien)/i;
        if (!isOfficialChannel && l2 && l1.length >= 2 && l1.length <= 45 && !roleRe.test(l1) && roleRe.test(l2)) {
          firstLine = `${l2} в ${l1}`;
        } else {
          firstLine = l1;
        }
      } else if (
        isOfficialChannel &&
        lines.length >= 2 &&
        /^(открываем|открыли|запускаем|объявляем)\s+набор\s+на\b/i.test(lines[1])
      ) {
        firstLine = lines[1].replace(/^[^\p{L}\p{N}]+/u, '').trim();
      }

      if (!firstLine) continue;
      const { title: rawCleanTitle, company: extractedCompany } = extractTitleAndCompany(firstLine, companyInfo.name || 'IT-Компания');
      const cleanedEmojiTitle = rawCleanTitle
        .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]+\s*$/gu, '')
        .trim();
      const title = cleanedEmojiTitle.length > 75 ? cleanedEmojiTitle.slice(0, 72) + '...' : cleanedEmojiTitle;

      if (!isLinkOnlyPost && !isStrictVacancyPost(title, text)) {
        continue;
      }

      let applyUrl = directJobAnchors[0]?.url || null;
      if (!applyUrl) {
        // Accept direct Telegram post ONLY if it contains real contact/application instructions (not empty news)
        const hasHttpActionLink = anchorMatches.some((m) => /^https?:\/\//i.test(m[1]) && !m[1].includes('?q='));
        const hasApplyInstructions =
          /@[a-zA-Z0-9_]{4,}/.test(text) ||
          /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text) ||
          textLower.includes('резюме') ||
          textLower.includes('отклик') ||
          textLower.includes('пишите') ||
          textLower.includes('заявк') ||
          textLower.includes('подать') ||
          textLower.includes('подавай') ||
          textLower.includes('приходи на стажировк') ||
          textLower.includes('новый набор') ||
          textLower.includes('открыт набор') ||
          textLower.includes('открыли набор') ||
          textLower.includes('отправить резюме') ||
          (isOfficialChannel && hasHttpActionLink);

        if (!hasApplyInstructions) continue;
        applyUrl = postUrl;
      }

      // Extract structured company line if present (`Компания: ...`)
      let finalCompany = isOfficialChannel ? (companyInfo.name || extractedCompany) : extractedCompany;
      const structuredComp = lines.find((l) => /^[^a-zа-яё]*компания(?:\s*\/\s*проект)?\s*:/i.test(l));
      if (structuredComp && !isOfficialChannel) {
        finalCompany = structuredComp.replace(/^[^:]+:/, '').trim() || finalCompany;
      }
      if (applyUrl.includes('ozon.tech/vacancies/')) finalCompany = 'Ozon Tech';
      const compObj = isOfficialChannel ? null : findCompanyByQuery(finalCompany);
      const companyId = isOfficialChannel ? companyInfo.id : (compObj ? compObj.id : (companyInfo.id || 'aggregator'));
      const companyName = isOfficialChannel
        ? (companyInfo.name || finalCompany)
        : (compObj ? compObj.name : normalizeKnownCompanyName(finalCompany, companyInfo.name || 'IT-Компания'));

      const { directionId, subTrackId } = detectVacancyTrack(title, text);

      let format = 'Удаленно';
      if (textLower.includes('гибрид') || textLower.includes('hybrid')) format = 'Гибрид';
      else if (textLower.includes('офис') || textLower.includes('office')) format = 'Офис';

      let location = 'Москва / Удаленно';
      if (companyId === 'directum' || textLower.includes('ижевск')) location = 'Ижевск / Удаленно';
      else if (textLower.includes('екатеринбург')) location = 'Екатеринбург / Удаленно';
      else if (textLower.includes('санкт-петербург') || textLower.includes('питер') || textLower.includes('спб')) location = 'Санкт-Петербург / Удаленно';
      else if (format === 'Удаленно') location = 'Удаленно';

      let salary = 'По договорённости';
      const salaryMatch = text.match(/(?:от\s*(\d+[\s\d]*)|до\s*(\d+[\s\d]*)|(\d+[\s\d]*))\s*(?:₽|руб|тыс|RUR)/i);
      if (salaryMatch) {
        salary = formatSalary(salaryMatch[0].trim());
      }

      const postId = directJobAnchors[0]?.url
        ? directJobAnchors[0].url.replace(/^https?:\/\//, '').replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 48)
        : postSlug.replace('/', '-');

      posts.push({
        id: `tg-${postId}`,
        companyId,
        company: companyName,
        title: normalizeVacancyTitle(title, text, companyName),
        salary,
        format,
        location,
        channel: '@' + cleanHandle,
        sourceChannel: '@' + cleanHandle,
        directionId,
        subTrackId,
        url: applyUrl,
        applyUrl,
        postUrl,
        sourcePostUrl: postUrl,
        publishedAt,
        description: text.slice(0, 320) + (text.length > 320 ? '...' : ''),
        tags: buildCleanVacancyTags(companyName, subTrackId, text),
        sourceType: 'telegram',
        needsTitleEnrichment: isLinkOnlyPost,
        ...cleanDeadlineMeta,
        isActive: true,
      });
    }

    return posts;
  } catch (err) {
    console.warn(`[Parser] Ошибка парсинга @${channelHandle.replace(/^@/, '')}:`, err.message);
    return [];
  }
}

/**
 * Scan all monitored Telegram channels (official target employers & aggregators) in polite batches
 */
export async function parseTelegramChannels() {
  console.log(`[Parser] ⚡ Запуск сканирования ${ALL_TARGET_TG_CHANNELS.length} Telegram-каналов (батчами по 6)...`);

  const results = [];
  const BATCH_SIZE = 6;
  for (let i = 0; i < ALL_TARGET_TG_CHANNELS.length; i += BATCH_SIZE) {
    const batch = ALL_TARGET_TG_CHANNELS.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.allSettled(
      batch.map(async (ch) => {
        try {
          const posts = await parseChannelPosts(ch.handle, {
            id: ch.companyId,
            name: ch.company,
            shortName: ch.company,
          });
          if (posts.length > 0) {
            console.log(`[Parser] @${ch.handle.replace(/^@/, '')} — спарсено ${posts.length} вакансий`);
            return posts;
          }
        } catch (err) {
          console.warn(`[Parser] @${ch.handle.replace(/^@/, '')} — ${err.message}`);
        }
        return [];
      })
    );
    results.push(...batchResults);
    if (i + BATCH_SIZE < ALL_TARGET_TG_CHANNELS.length) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  const parsed = [];
  const seenKeys = new Set();
  for (const item of results) {
    if (item.status === 'fulfilled' && Array.isArray(item.value)) {
      for (const v of item.value) {
        const normUrl = (v.applyUrl || v.url || '').toLowerCase();
        const isTgPostUrl = /^https?:\/\/t\.me\/[a-z0-9_]+\/\d+$/i.test(normUrl);
        const dedupeKey = isTgPostUrl
          ? `${normUrl}::${(v.company || '').toLowerCase()}_${(v.title || '').toLowerCase()}`
          : normUrl;
        if (normUrl && !seenKeys.has(dedupeKey)) {
          seenKeys.add(dedupeKey);
          parsed.push(v);
        }
      }
    }
  }

  return parsed;
}

export const PORTAL_FALLBACK_VACANCIES = [];

/**
 * Verifies a single vacancy URL live over HTTP and enriches metadata from schema.org JobPosting / DOM.
 * Returns { ok: boolean, reason?: string, enriched?: Partial<Internship> }
 */
export async function verifyVacancyUrlLive(item) {
  const url = (item.applyUrl || item.url || '').trim();
  if (!isDirectVacancyUrl(url)) {
    return { ok: false, reason: 'non_direct_url' };
  }

  // Strip URL hash before server HTTP request
  const urlWithoutHash = url.split('#')[0];

  // Heavy SPA pages (3MB+ JS bundles like yandex.ru/yaintern/*) verify cleanly & fast via HTTP HEAD
  if (/^https?:\/\/yandex\.ru\/yaintern\/[a-z_-]+\/?$/i.test(urlWithoutHash)) {
    try {
      const headRes = await fetch(urlWithoutHash, {
        method: 'HEAD',
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 Chrome/125.0.0.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (headRes.ok) {
        return {
          ok: true,
          enriched: {
            isVerified: true,
            verifiedAt: new Date().toISOString(),
            recruitmentType: 'constant',
            applicationDeadline: 'Круглый год',
          },
        };
      }
      return { ok: false, reason: `http_${headRes.status}` };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  }

  // Telegram single posts (t.me/channel/123) verify against t.me/channel/123?embed=1
  let fetchUrl = urlWithoutHash;
  const tgMatch = urlWithoutHash.match(/^https?:\/\/t\.me\/([a-zA-Z0-9_]+)\/(\d+)/i);
  if (tgMatch) {
    fetchUrl = `https://t.me/${tgMatch[1]}/${tgMatch[2]}?embed=1`;
  }

  try {
    let res;
    try {
      res = await fetch(fetchUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'Accept-Language': 'ru-RU,ru;q=0.9',
        },
        signal: AbortSignal.timeout(8500),
      });
    } catch (firstErr) {
      if (String(firstErr?.message || '').toLowerCase().includes('abort') || String(firstErr?.message || '').toLowerCase().includes('timeout')) {
        await new Promise((r) => setTimeout(r, 700));
        res = await fetch(fetchUrl, {
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            'Accept-Language': 'ru-RU,ru;q=0.9',
          },
          signal: AbortSignal.timeout(9500),
        });
      } else {
        throw firstErr;
      }
    }

    if (res.status === 404 || res.status === 410 || res.status >= 500) {
      return { ok: false, reason: `http_${res.status}` };
    }
    if (res.status === 403 && !url.includes('tbank.ru') && !url.includes('kontur.ru') && !url.includes('ozon.tech')) {
      return { ok: false, reason: 'http_403' };
    }

    const html = await res.text();
    const low = html.toLowerCase();
    const normalizedHtml = html.replace(/&nbsp;|\u00a0/gi, ' ');

    // Recognize Kontur ServicePipe challenge (domain is alive 200 in user's browser)
    if (url.includes('kontur.ru/education/internship') && (html.includes('sp-static.kontur.host') || res.status === 200)) {
      return { ok: true, enriched: { isVerified: true, verifiedAt: new Date().toISOString() } };
    }

    // Reject soft-404 on T-Bank
    if (url.includes('education.tbank.ru') && (low.includes('404 |') || low.includes('страница не найдена'))) {
      return { ok: false, reason: 'tbank_404' };
    }

    // Common dead/closed page indicators
    if (
      low.includes('запрашиваемая страница не существует') ||
      low.includes('tgme_widget_message_error') ||
      (low.includes('страница не найдена') && !low.includes('ваканси'))
    ) {
      return { ok: false, reason: 'not_found_content' };
    }

    // Verified Telegram post via ?embed=1
    if (tgMatch && html.includes('tgme_widget_message_text')) {
      return { ok: true, enriched: { isVerified: true, verifiedAt: new Date().toISOString() } };
    }

    // Specific HH.ru archive check
    if (url.includes('hh.ru/vacancy/')) {
      if (html.includes('vacancy-archive-description') || !html.includes('vacancy-response-link')) {
        return { ok: false, reason: 'hh_archived' };
      }
    }

    // Specific Habr Career archive check
    if (url.includes('career.habr.com/vacancies/')) {
      if (low.includes('вакансия в архиве') || low.includes('вакансия закрыта')) {
        return { ok: false, reason: 'habr_archived' };
      }
    }

    // Specific portal closed checks
    if (
      url.includes('start.avito.ru') ||
      url.includes('sbergraduate.ru') ||
      url.includes('internship.vk.company')
    ) {
      if (
        low.includes('набор закрыт') ||
        low.includes('приём заявок до 30 августа') ||
        low.includes('скоро тут что-то будет')
      ) {
        return { ok: false, reason: 'portal_closed' };
      }
    }

    // Try extracting rich JobPosting JSON-LD metadata
    const enriched = { isVerified: true, verifiedAt: new Date().toISOString() };
    const ldMatch = html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
    if (ldMatch) {
      try {
        const ld = JSON.parse(ldMatch[1]);
        if (ld.validThrough) {
          const validTime = new Date(ld.validThrough).getTime();
          if (!isNaN(validTime) && validTime < Date.now()) {
            return { ok: false, reason: 'expired_validThrough' };
          }
          enriched.expiresAt = ld.validThrough;
        }
        if (ld.hiringOrganization?.name && !/^tg\s*@/i.test(ld.hiringOrganization.name)) {
          const rawOrg = ld.hiringOrganization.name.replace(/\. IT$/, '').trim();
          const compObj = findCompanyByQuery(rawOrg);
          enriched.company = compObj ? compObj.name : normalizeKnownCompanyName(rawOrg, item.company);
          enriched.companyId = compObj ? compObj.id : item.companyId;
        }
        if (ld.title && typeof ld.title === 'string' && !ld.title.toLowerCase().includes('young')) {
          enriched.title = normalizeVacancyTitle(
            ld.title.trim(),
            typeof ld.description === 'string' ? ld.description : '',
            enriched.company || item.company
          );
        }
        if (ld.jobLocationType === 'TELECOMMUTE') {
          enriched.format = 'Удаленно';
        }
        if (ld.jobLocation?.address?.addressLocality) {
          const city = ld.jobLocation.address.addressLocality;
          enriched.location = enriched.format === 'Удаленно' ? `${city} / Удаленно` : city;
        }
        if (ld.baseSalary?.value) {
          const v = ld.baseSalary.value;
          const salObj = {
            from: v.minValue || (v.value && !v.maxValue ? v.value : undefined),
            to: v.maxValue,
            amount: v.value,
            currency: ld.baseSalary.currency || 'RUB',
          };
          const fmt = formatSalary(salObj);
          if (fmt !== 'По договорённости') enriched.salary = fmt;
        }
        if (ld.description && typeof ld.description === 'string') {
          const cleanDesc = ld.description
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/&quot;/g, '"')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleanDesc.length > 40) {
            enriched.description = cleanDesc.slice(0, 320) + (cleanDesc.length > 320 ? '...' : '');
          }
        }
        if (ld.datePosted) {
          enriched.publishedAt = ld.datePosted;
        }
      } catch {}
    }

    // Fallback DOM title enrichment for link-only TG posts (e.g. @jun_jobs -> hh.ru / ozon.tech / hirehi.ru)
    if (item.needsTitleEnrichment && !enriched.title) {
      const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      const ogTitleMatch = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
      const extractedHeading = (h1Match?.[1] || ogTitleMatch?.[1] || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s*[-|—]\s*(?:Ozon Tech|Вакансия).*$/i, '')
        .trim();
      if (extractedHeading && extractedHeading.length >= 4) {
        enriched.title = normalizeVacancyTitle(extractedHeading.slice(0, 80), '', enriched.company || item.company);
      }
    }

    // T-Bank Start deadline detection directly from live HTML
    if (url.includes('education.tbank.ru/start/')) {
      if (normalizedHtml.includes('31 января')) {
        enriched.recruitmentType = 'scheduled';
        enriched.applicationDeadline = 'до 31 января';
        enriched.deadlineNote = 'Заявка до 31 января • Экзамен 25–31 января';
        enriched.expiresAt = getNextJan31Iso();
      } else if (!item.recruitmentType) {
        enriched.recruitmentType = 'constant';
        enriched.applicationDeadline = 'Круглый год';
        enriched.deadlineNote = 'Постоянный набор / запись на ближайший поток';
      }
    }

    // Fallback HH.ru salary from DOM
    if (url.includes('hh.ru/vacancy/') && !enriched.salary) {
      const hhSal = html.match(/data-qa="vacancy-salary"[^>]*>([\s\S]*?)<\/span>/);
      if (hhSal) {
        const cleanSal = hhSal[1].replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00a0/g, ' ').trim();
        const fmt = formatSalary(cleanSal);
        if (fmt !== 'По договорённости') enriched.salary = fmt;
      }
    }

    return { ok: true, enriched };
  } catch (err) {
    const causeCode = err?.cause?.code || err?.message || '';
    if (
      (String(causeCode).includes('SELF_SIGNED_CERT_IN_CHAIN') || String(causeCode).includes('UNABLE_TO_VERIFY')) &&
      (url.includes('.ru/') || url.includes('.tbank.ru/'))
    ) {
      return { ok: true, enriched: { isVerified: true, verifiedAt: new Date().toISOString() } };
    }
    return { ok: false, reason: err.message };
  }
}

/**
 * Live parsing of target employer career websites, hh.ru, Habr Career API, & Yandex Jobs API
 */
export async function parseCareerWebsites() {
  console.log(`[Parser] 🌐 Запуск парсинга карьерных сайтов и официальных источников (${CAREER_WEBSITES_DATA.length} источников)...`);

  const parsed = [];

  // 1. Directum Career Portal (https://career.directum.ru/vacancy)
  try {
    const res = await fetch('https://career.directum.ru/vacancy', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const html = await res.text();
      const items = [...html.matchAll(/<div class="vacancy-item__content js-vacancy-item">([\s\S]*?)<\/div>\s*<\/div>/g)];

      for (const it of items) {
        const linkMatch = it[1].match(/<a href="([^"]+)" class="vacancy-link">([^<]+)<\/a>/);
        const cityMatch = it[1].match(/data-city="([^"]+)"/);

        if (linkMatch) {
          const rawTitle = linkMatch[2].trim();
          const href = linkMatch[1];
          let city = 'Ижевск';
          if (cityMatch) {
            city = cityMatch[1].replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
          }

          if (!isStrictVacancyPost(rawTitle, '')) continue;
          const { directionId, subTrackId } = detectVacancyTrack(rawTitle);
          const rawUrl = href.startsWith('http') ? href : `https://career.directum.ru${href}`;

          if (!isDirectVacancyUrl(rawUrl)) continue;
          parsed.push({
            id: `site-directum-${href.replace(/[^a-zA-Z0-9_-]/g, '')}`,
            companyId: 'directum',
            company: 'Directum',
            title: normalizeVacancyTitle(rawTitle, '', 'Directum'),
            salary: 'По договорённости',
            format: city.toLowerCase().includes('удал') ? 'Удаленно' : 'Гибрид',
            location: city.includes('Ижевск') ? 'Ижевск (Офис / Гибрид)' : city,
            channel: 'career.directum.ru',
            sourceChannel: 'career.directum.ru',
            directionId,
            subTrackId,
            url: rawUrl,
            applyUrl: rawUrl,
            publishedAt: new Date().toISOString(),
            description: `Официальная вакансия Directum в Ижевске: развитие платформы Directum RX.`,
            tags: ['Directum RX', 'Ижевск', subTrackId.toUpperCase()],
            sourceType: 'portal',
            isActive: true,
          });
        }
      }
      console.log(`[Parser] career.directum.ru — спарсено ${parsed.length} вакансий`);
    }
  } catch (err) {
    console.warn('[Parser] Ошибка парсинга career.directum.ru:', err.message);
  }

  // 1.1 Avito Career Portal (direct vacancy links)
  try {
    const res = await fetch('https://career.avito.com/vacancies/?search=стажер', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const html = await res.text();
      const items = [...html.matchAll(/<a[^>]+href="(\/vacancies\/[a-zA-Z0-9_-]+\/\d+\/?)"[^>]*>([\s\S]*?)<\/a>/g)];
      let count = 0;
      const seen = new Set();
      for (const it of items) {
        const rawTitle = it[2].replace(/<[^>]+>/g, '').trim();
        const href = it[1];
        if (!rawTitle || seen.has(href)) continue;
        seen.add(href);

        if (!isStrictVacancyPost(rawTitle, '')) continue;
        const rawUrl = href.startsWith('http') ? href : `https://career.avito.com${href}`;
        if (!isDirectVacancyUrl(rawUrl)) continue;
        count++;

        const { directionId, subTrackId } = detectVacancyTrack(rawTitle);
        const numId = href.replace(/[^0-9]/g, '');
        if (!numId) continue;

        parsed.push({
          id: `site-avito-${numId}`,
          companyId: 'avito',
          company: 'Авито',
          title: normalizeVacancyTitle(rawTitle, '', 'Авито'),
          salary: 'По договорённости',
          format: 'Гибрид',
          location: 'Москва / Санкт-Петербург / Удаленно',
          channel: 'career.avito.com',
          sourceChannel: 'career.avito.com',
          directionId,
          subTrackId,
          url: rawUrl,
          applyUrl: rawUrl,
          publishedAt: new Date().toISOString(),
          description: `Прямая вакансия Avito Tech: участие в развитии сервисов Авито.`,
          tags: ['Авито', 'Avito Tech', subTrackId.toUpperCase()],
          sourceType: 'portal',
          isActive: true,
        });
        if (count >= 5) break;
      }
      if (count > 0) {
        console.log(`[Parser] career.avito.com — спарсено ${count} прямых вакансий`);
      }
    }
  } catch (err) {
    console.warn('[Parser] Ошибка парсинга career.avito.com:', err.message);
  }

  // 2. Official Target Employers: T-Bank Т-Старт, Yandex Internships (yaintern + Jobs API cursor), T1, Kontur
  const isTestModeFast = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  // 2.1 T-Bank Т-Старт (live checks: tracks with "до 31 января" deadline AND constant/open tracks)
  const TBANK_START_TRACKS = [
    { slug: 'frontend', title: 'Стажёр Frontend-разработчик (React / Angular)', directionId: 'frontend', subTrackId: 'react', salary: 'от 65 000 до 85 000 ₽', tags: ['React', 'TypeScript', 'Angular', 'Node.js'], hasJan31: true },
    { slug: 'java', title: 'Стажёр Java-разработчик', directionId: 'backend', subTrackId: 'java', salary: 'от 75 000 до 95 000 ₽', tags: ['Java 21', 'Spring Boot', 'Kafka', 'PostgreSQL'], hasJan31: true },
    { slug: 'dotnet', title: 'Стажёр C# / .NET-разработчик', directionId: 'backend', subTrackId: 'java', salary: 'от 70 000 до 90 000 ₽', tags: ['C#', '.NET', 'ASP.NET Core', 'SQL'], hasJan31: true },
    { slug: 'scala', title: 'Стажёр Scala-разработчик', directionId: 'backend', subTrackId: 'java', salary: 'от 75 000 до 95 000 ₽', tags: ['Scala', 'Functional', 'PostgreSQL', 'Kafka'], hasJan31: true },
    { slug: 'sre_engineer', title: 'Стажёр DevOps / SRE-инженер', directionId: 'devops', subTrackId: 'cicd_docker', salary: 'от 75 000 до 95 000 ₽', tags: ['Linux', 'SRE', 'Docker', 'Kubernetes'], hasJan31: true },
    { slug: 'android', title: 'Стажёр Android-разработчик (Kotlin)', directionId: 'mobile', subTrackId: 'android', salary: 'от 70 000 до 90 000 ₽', tags: ['Kotlin', 'Android SDK', 'Coroutines'], hasJan31: true },
    { slug: 'ios', title: 'Стажёр iOS-разработчик (Swift)', directionId: 'mobile', subTrackId: 'ios', salary: 'от 70 000 до 90 000 ₽', tags: ['Swift', 'UIKit', 'SwiftUI'], hasJan31: true },
    { slug: 'ml_engineer', title: 'Стажёр ML-инженер (Machine Learning)', directionId: 'data_science', subTrackId: 'ml', salary: 'от 75 000 до 95 000 ₽', tags: ['Python', 'ML', 'PyTorch', 'CatBoost'], hasJan31: true },
    { slug: 'analyst', title: 'Стажёр Продуктовый / Бизнес-аналитик', directionId: 'data_science', subTrackId: 'analytics', salary: 'от 65 000 до 85 000 ₽', tags: ['SQL', 'Python', 'A/B тесты', 'Аналитика'], hasJan31: true },
    { slug: 'dwh', title: 'Стажёр ИТ-аналитик / DWH (SQL)', directionId: 'data_science', subTrackId: 'analytics', salary: 'от 65 000 до 85 000 ₽', tags: ['SQL', 'DWH', 'Системный анализ', 'ETL'], hasJan31: true },
    // Tracks on education.tbank.ru/start/ without the 31 Jan cutoff (constant waitlist / ongoing streams)
    { slug: 'python', title: 'Стажёр Backend-разработчик (Python)', directionId: 'backend', subTrackId: 'python', salary: 'от 70 000 до 90 000 ₽', tags: ['Python', 'Flask', 'FastAPI', 'PostgreSQL'], hasJan31: false },
    { slug: 'go', title: 'Стажёр Golang-разработчик', directionId: 'backend', subTrackId: 'golang', salary: 'от 75 000 до 95 000 ₽', tags: ['Golang', 'PostgreSQL', 'gRPC', 'Linux'], hasJan31: false },
    { slug: 'quality_engineer', title: 'Стажёр QA-инженер (Тестирование и автотесты)', directionId: 'qa', subTrackId: 'auto_qa', salary: 'от 60 000 до 80 000 ₽', tags: ['QA', 'Python', 'API', 'Auto QA'], hasJan31: false },
  ];

  let tbankCount = 0;
  const nowIso = new Date().toISOString();
  if (!isTestModeFast) {
    const tbankResults = [];
    for (let i = 0; i < TBANK_START_TRACKS.length; i += 6) {
      const chunk = TBANK_START_TRACKS.slice(i, i + 6);
      const chunkRes = await Promise.allSettled(
        chunk.map(async (tr) => {
          const directUrl = `https://education.tbank.ru/start/${tr.slug}/`;
          let scheduled = tr.hasJan31;
          try {
            const r = await fetch(directUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 Chrome/125.0.0.0', 'Accept-Language': 'ru-RU,ru;q=0.9' },
              signal: AbortSignal.timeout(7000),
            });
            if (!r.ok) return null;
            const html = (await r.text()).replace(/&nbsp;|\u00a0/gi, ' ');
            if (html.includes('404 |')) return null;
            scheduled = html.includes('31 января');
          } catch {
            // Allow Russian CA fallback tracks already curated cleanly
          }
          return { tr, directUrl, scheduled };
        })
      );
      tbankResults.push(...chunkRes);
    }
    for (const r of tbankResults) {
      if (r.status === 'fulfilled' && r.value) {
        const { tr, directUrl, scheduled } = r.value;
        tbankCount++;
        parsed.push({
          id: `tbank-start-${tr.slug}`,
          companyId: 'tbank',
          company: 'Т-Банк',
          title: tr.title,
          salary: tr.salary,
          format: 'Удаленно',
          location: 'Москва / Санкт-Петербург / Удаленно',
          channel: 'education.tbank.ru',
          sourceChannel: 'education.tbank.ru',
          directionId: tr.directionId,
          subTrackId: tr.subTrackId,
          url: directUrl,
          applyUrl: directUrl,
          publishedAt: nowIso,
          description: scheduled
            ? `Оплачиваемая финтех-стажировка Т-Старт (отбор до 31 января, экзамен 25–31 января): ${tr.title}.`
            : `Оплачиваемая финтех-стажировка Т-Старт (постоянный набор и запись на поток): ${tr.title}.`,
          tags: [...tr.tags, scheduled ? 'Набор до 31 января' : 'Постоянный набор'],
          sourceType: 'portal',
          recruitmentType: scheduled ? 'scheduled' : 'constant',
          applicationDeadline: scheduled ? 'до 31 января' : 'Круглый год',
          deadlineNote: scheduled ? 'Заявка до 31 января • Экзамен 25–31 января' : 'Постоянный набор / без фиксированного дедлайна',
          expiresAt: scheduled ? getNextJan31Iso() : undefined,
          isActive: true,
        });
      }
    }
    if (tbankCount > 0) console.log(`[Parser] education.tbank.ru/start/ — спарсено ${tbankCount} треков Т-Банка`);
  }

  // 2.2 Yandex Internships official tracks (yandex.ru/yaintern/*) + Yandex Jobs API (with cursor pagination)
  const YANDEX_YAINTERN_TRACKS = [
    { slug: 'backend', title: 'Стажёр Backend-разработчик (Python / Go / C++ / Java)', directionId: 'backend', subTrackId: 'python', salary: 'от 75 000 до 100 000 ₽', tags: ['Python', 'Golang', 'C++', 'Backend'] },
    { slug: 'frontend', title: 'Стажёр Frontend-разработчик (React / TypeScript)', directionId: 'frontend', subTrackId: 'react', salary: 'от 75 000 до 100 000 ₽', tags: ['React', 'TypeScript', 'JavaScript', 'Frontend'] },
    { slug: 'ml', title: 'Стажёр Machine Learning / AI Engineer', directionId: 'data_science', subTrackId: 'ml', salary: 'от 80 000 до 105 000 ₽', tags: ['Python', 'ML', 'PyTorch', 'Deep Learning'] },
    { slug: 'analytics', title: 'Стажёр Аналитик данных (SQL / A/B тесты)', directionId: 'data_science', subTrackId: 'analytics', salary: 'от 70 000 до 95 000 ₽', tags: ['SQL', 'Python', 'Аналитика данных', 'A/B тесты'] },
    { slug: 'mobile', title: 'Стажёр Mobile-разработчик (iOS / Android)', directionId: 'mobile', subTrackId: 'android', salary: 'от 75 000 до 95 000 ₽', tags: ['Kotlin', 'Swift', 'Android', 'iOS'] },
    { slug: 'devops', title: 'Стажёр DevOps / SRE / Инфраструктура', directionId: 'devops', subTrackId: 'cicd_docker', salary: 'от 75 000 до 95 000 ₽', tags: ['Linux', 'Docker', 'Kubernetes', 'DevOps'] },
    { slug: 'qa', title: 'Стажёр Инженер по тестированию (QA / Auto QA)', directionId: 'qa', subTrackId: 'auto_qa', salary: 'от 65 000 до 85 000 ₽', tags: ['QA', 'Python', 'Тестирование', 'Auto QA'] },
  ];

  let yaTrackCount = 0;
  if (!isTestModeFast) {
    const yaTrackResults = await Promise.allSettled(
      YANDEX_YAINTERN_TRACKS.map(async (tr) => {
        const directUrl = `https://yandex.ru/yaintern/${tr.slug}`;
        const r = await fetch(directUrl, {
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0 Chrome/125.0.0.0', 'Accept-Language': 'ru-RU,ru;q=0.9' },
          signal: AbortSignal.timeout(6000),
        });
        if (!r.ok) return null;
        return { tr, directUrl };
      })
    );
    for (const r of yaTrackResults) {
      if (r.status === 'fulfilled' && r.value) {
        const { tr, directUrl } = r.value;
        yaTrackCount++;
        parsed.push({
          id: `yandex-yaintern-${tr.slug}`,
          companyId: 'yandex',
          company: 'Яндекс',
          title: tr.title,
          salary: tr.salary,
          format: 'Гибрид',
          location: 'Москва / Екатеринбург / Санкт-Петербург / Удаленно',
          channel: 'yandex.ru',
          sourceChannel: 'yandex.ru',
          directionId: tr.directionId,
          subTrackId: tr.subTrackId,
          url: directUrl,
          applyUrl: directUrl,
          publishedAt: nowIso,
          description: `Официальная оплачиваемая стажировка Яндекса (Постоянный набор круглый год): ${tr.title}.`,
          tags: [...tr.tags, 'Постоянный набор'],
          sourceType: 'portal',
          recruitmentType: 'constant',
          applicationDeadline: 'Круглый год',
          deadlineNote: 'Постоянный круглогодичный набор',
          isActive: true,
        });
      }
    }
    if (yaTrackCount > 0) console.log(`[Parser] yandex.ru/yaintern — спарсено ${yaTrackCount} направлений Яндекса`);
  }

  // 2.3 Yandex Jobs Official JSON API (cursor-paginated intern + junior IT roles)
  try {
    let yaApiCount = 0;
    let nextUrl = 'https://yandex.ru/jobs/api/publications?pro_levels=intern&page_size=40';
    for (let page = 0; page < (isTestModeFast ? 1 : 4) && nextUrl; page++) {
      const res = await fetch(nextUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) break;
      const yData = await res.json();
      for (const it of yData.results || []) {
        const title = (it.title || '').trim();
        const summary = (it.short_summary || '').trim();
        if (!title || !isStrictVacancyPost(title, `стажер ${summary}`)) continue;
        const slug = it.publication_slug_url;
        if (!slug) continue;
        const directUrl = `https://yandex.ru/jobs/vacancies/${slug}`;
        const { directionId, subTrackId } = detectVacancyTrack(title, summary);
        const cities = (it.vacancy?.cities || []).map((c) => c.name).filter(Boolean);
        const isRemote = (it.vacancy?.work_modes || []).some((m) => m.slug === 'remote');
        yaApiCount++;

        parsed.push({
          id: `yandex-api-${it.id}`,
          companyId: 'yandex',
          company: 'Яндекс',
          title: normalizeVacancyTitle(title, summary, 'Яндекс'),
          salary: 'По договорённости',
          format: isRemote ? 'Удаленно' : cities.length > 0 ? 'Гибрид' : 'Удаленно',
          location: cities.slice(0, 2).join(' / ') || 'Москва / Удаленно',
          channel: 'yandex.ru',
          sourceChannel: 'yandex.ru',
          directionId,
          subTrackId,
          url: directUrl,
          applyUrl: directUrl,
          publishedAt: it.modified || nowIso,
          description: summary || `Стажировка в Яндексе (${title}). Постоянный набор.`,
          tags: ['Яндекс', subTrackId.toUpperCase(), 'Стажировка', 'Постоянный набор'],
          sourceType: 'portal',
          recruitmentType: 'constant',
          applicationDeadline: 'Круглый год',
          isActive: true,
        });
      }
      nextUrl = yData.next ? (yData.next.startsWith('http') ? yData.next : `https://yandex.ru${yData.next}`) : null;
    }
    if (yaApiCount > 0) {
      console.log(`[Parser] yandex.ru/jobs API — спарсено ${yaApiCount} IT-стажировок`);
    }
  } catch (err) {
    console.warn('[Parser] Ошибка парсинга Yandex Jobs API:', err.message);
  }

  // 2.4 Холдинг Т1 (Official API + live debut/internship tracks)
  try {
    const t1Res = await fetch('https://career.t1.ru/api/hh/vacancies?employer_id=4649269&per_page=50', {
      headers: { 'User-Agent': 'Mozilla/5.0 Chrome/125.0.0.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (t1Res.ok) {
      const t1Data = await t1Res.json();
      let t1ApiCount = 0;
      for (const v of t1Data.items || []) {
        const title = (v.name || '').trim();
        if (!title || !isStrictVacancyPost(title, v.experience?.name || '')) continue;
        const directUrl = `https://career.t1.ru/vacancies/vacancy-detail?id=${v.id}`;
        const { directionId, subTrackId } = detectVacancyTrack(title);
        t1ApiCount++;
        parsed.push({
          id: `t1-api-${v.id}`,
          companyId: 't1',
          company: 'Холдинг Т1',
          title: normalizeVacancyTitle(title, '', 'Холдинг Т1'),
          salary: formatSalary(v.salary),
          format: v.schedule?.id === 'remote' ? 'Удаленно' : 'Гибрид',
          location: v.area?.name || 'Москва / Удаленно',
          channel: 'career.t1.ru',
          sourceChannel: 'career.t1.ru',
          directionId,
          subTrackId,
          url: directUrl,
          applyUrl: directUrl,
          publishedAt: v.published_at || nowIso,
          description: `Открытая позиция в Холдинге Т1: ${title}.`,
          tags: ['Холдинг Т1', subTrackId.toUpperCase(), 'Постоянный набор'],
          sourceType: 'portal',
          recruitmentType: 'constant',
          applicationDeadline: 'Круглый год',
          isActive: true,
        });
      }
      if (t1ApiCount > 0) console.log(`[Parser] career.t1.ru API — спарсено ${t1ApiCount} вакансий Т1`);
    }
  } catch (err) {
    console.warn('[Parser] Ошибка парсинга T1 API:', err.message);
  }

  if (!isTestModeFast) {
    const T1_DEBUT_TRACKS = [
      { slug: 'java_developer', title: 'Стажёр Java-разработчик (Стажировка Т1)', directionId: 'backend', subTrackId: 'java', tags: ['Java', 'Spring Boot', 'PostgreSQL', 'Постоянный набор'] },
      { slug: 'frontend_developer', title: 'Стажёр Frontend-разработчик (React / Т1)', directionId: 'frontend', subTrackId: 'react', tags: ['React', 'TypeScript', 'JavaScript', 'Постоянный набор'] },
      { slug: 'devops', title: 'Стажёр Прикладной администратор / DevOps (Т1)', directionId: 'devops', subTrackId: 'cicd_docker', tags: ['DevOps', 'Linux', 'Docker', 'CI/CD', 'Постоянный набор'] },
      { slug: 'manual_qa_engineer', title: 'Стажёр Ручной тестировщик (QA / Т1)', directionId: 'qa', subTrackId: 'manual_qa', tags: ['Manual QA', 'API', 'SQL', 'Тест-дизайн', 'Постоянный набор'] },
    ];
    for (const tr of T1_DEBUT_TRACKS) {
      const directUrl = `https://career.t1.ru/debut/internship/${tr.slug}`;
      parsed.push({
        id: `t1-debut-${tr.slug}`,
        companyId: 't1',
        company: 'Холдинг Т1',
        title: tr.title,
        salary: 'от 55 000 до 75 000 ₽',
        format: 'Удаленно',
        location: 'Москва / Санкт-Петербург / Удаленно',
        channel: 'career.t1.ru',
        sourceChannel: 'career.t1.ru',
        directionId: tr.directionId,
        subTrackId: tr.subTrackId,
        url: directUrl,
        applyUrl: directUrl,
        publishedAt: nowIso,
        description: `Официальная программа стажировок Холдинга Т1 (${tr.title}). Подача анкеты и уведомление о новом наборе на портале Т1.`,
        tags: tr.tags,
        sourceType: 'portal',
        recruitmentType: 'constant',
        applicationDeadline: 'Круглый год',
        deadlineNote: 'Карьерный портал Т1 • Лист ожидания / Потоки',
        isActive: true,
      });
    }

    // 2.5 СКБ Контур (Контур.Старт — рабочая официальная страница стажировок)
    const KONTUR_TRACKS = [
      { hash: 'backend', title: 'Стажёр Backend-разработчик (C# / Python / Контур.Старт)', directionId: 'backend', subTrackId: 'python', tags: ['C#', 'Python', '.NET', 'SQL', 'Постоянный набор'] },
      { hash: 'frontend', title: 'Стажёр Frontend-разработчик (React / TypeScript / Контур.Старт)', directionId: 'frontend', subTrackId: 'react', tags: ['React', 'TypeScript', 'Angular', 'CSS', 'Постоянный набор'] },
      { hash: 'qa', title: 'Стажёр QA-инженер (Тестирование ПО / Контур.Старт)', directionId: 'qa', subTrackId: 'manual_qa', tags: ['QA', 'Тест-дизайн', 'Postman', 'SQL', 'Постоянный набор'] },
      { hash: 'analytics', title: 'Стажёр Системный и бизнес-аналитик (Контур.Старт)', directionId: 'data_science', subTrackId: 'analytics', tags: ['Системный анализ', 'SQL', 'REST API', 'Постоянный набор'] },
    ];
    for (const tr of KONTUR_TRACKS) {
      const directUrl = `https://kontur.ru/education/internship#${tr.hash}`;
      parsed.push({
        id: `kontur-start-${tr.hash}`,
        companyId: 'kontur',
        company: 'СКБ Контур',
        title: tr.title,
        salary: 'от 60 000 до 80 000 ₽',
        format: 'Удаленно',
        location: 'Екатеринбург / Москва / Удаленно',
        channel: 'kontur.ru',
        sourceChannel: 'kontur.ru',
        directionId: tr.directionId,
        subTrackId: tr.subTrackId,
        url: directUrl,
        applyUrl: directUrl,
        publishedAt: nowIso,
        description: `Официальная оплачиваемая стажировка «Контур.Старт»: ${tr.title}. Приём анкет и запись на потоки на сайте СКБ Контур.`,
        tags: tr.tags,
        sourceType: 'portal',
        recruitmentType: 'constant',
        applicationDeadline: 'Круглый год',
        deadlineNote: 'Контур.Старт • Постоянный приём анкет на поток',
        isActive: true,
      });
    }
  }

  // 3. Habr Career Official JSON API (qid=1 Intern & qid=3 Junior across ALL companies)
  try {
    for (const qid of [1, 3]) {
      const res = await fetch(`https://career.habr.com/api/frontend/vacancies?qid=${qid}&type=all&per_page=35`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const data = await res.json();
        let habrCount = 0;
        for (const v of data.list || []) {
          const title = (v.title || '').trim();
          const skillNames = (v.skills || []).map((s) => s.title).filter(Boolean);
          const qidContext = qid === 1 ? 'стажер intern' : 'junior';
          if (!isStrictVacancyPost(title, `${qidContext} ${skillNames.join(' ')}`)) continue;

          const directUrl = `https://career.habr.com/vacancies/${v.id}`;
          const { directionId, subTrackId } = detectVacancyTrack(title, skillNames.join(' '));
          const rawCompany = (v.company?.title || 'IT-Компания').trim();
          const compObj = findCompanyByQuery(rawCompany);
          const cleanCompanyName = compObj ? compObj.name : normalizeKnownCompanyName(rawCompany);
          const cleanHabrTitle = normalizeVacancyTitle(title, skillNames.join(' '), cleanCompanyName);
          const locs = (v.locations || []).map((l) => l.title).filter(Boolean);
          const format = v.remoteWork ? 'Удаленно' : locs.length > 0 ? 'Гибрид' : 'Удаленно';
          const location = locs.length > 0 ? `${locs.slice(0, 2).join(' / ')}${v.remoteWork ? ' / Удаленно' : ''}` : 'Удаленно';
          const salary = formatSalary(v.salary);
          habrCount++;

          parsed.push({
            id: `habr-${v.id}`,
            companyId: compObj ? compObj.id : 'other',
            company: cleanCompanyName,
            title: cleanHabrTitle,
            salary,
            format,
            location,
            channel: 'career.habr.com',
            sourceChannel: 'career.habr.com',
            directionId,
            subTrackId,
            url: directUrl,
            applyUrl: directUrl,
            publishedAt: v.publishedDate?.date || new Date().toISOString(),
            description: `${qid === 1 ? 'Стажировка' : 'Junior-вакансия'} в ${cleanCompanyName} на Хабр Карьере. Стек: ${skillNames.slice(0, 5).join(', ') || subTrackId.toUpperCase()}.`,
            tags: skillNames.length > 0 ? skillNames.slice(0, 5) : [subTrackId.toUpperCase()],
            sourceType: 'portal',
            isActive: true,
          });
        }
        if (habrCount > 0) {
          console.log(`[Parser] Хабр Карьера API (qid=${qid}) — спарсено ${habrCount} вакансий`);
        }
      }
    }
  } catch (err) {
    console.warn('[Parser] Ошибка парсинга Хабр Карьера API:', err.message);
  }

  // 4. HeadHunter live search for target employers AND general IT intern queries (fixes subdomains & drops ads)
  const hhSearches = [
    { id: '1740', companyId: 'yandex', company: 'Яндекс', defaultCity: 'Москва', url: 'https://hh.ru/search/vacancy?employer_id=1740&text=стажер+OR+junior&order_by=publication_time' },
    { id: '2180', companyId: 'ozon', company: 'Ozon Tech', defaultCity: 'Москва', url: 'https://hh.ru/search/vacancy?employer_id=2180&text=стажер+OR+junior&order_by=publication_time' },
    { id: '3529', companyId: 'sber', company: 'Сбер', defaultCity: 'Москва', url: 'https://hh.ru/search/vacancy?employer_id=3529&text=стажер+OR+junior&order_by=publication_time' },
    { id: '78638', companyId: 'tbank', company: 'Т-Банк', defaultCity: 'Москва', url: 'https://hh.ru/search/vacancy?employer_id=78638&text=стажер+OR+junior&order_by=publication_time' },
    { id: 'general-dev', companyId: 'other', company: '', defaultCity: 'Москва', url: 'https://hh.ru/search/vacancy?text=стажер+разработчик+OR+junior+developer+OR+стажер+qa&experience=noExperience&order_by=publication_time' },
  ];

  await Promise.allSettled(
    hhSearches.map(async (emp) => {
      try {
        const res = await fetch(emp.url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'ru-RU,ru;q=0.9',
          },
          signal: AbortSignal.timeout(5000),
        });

        if (res.ok) {
          const html = await res.text();
          const vacancyRegex = /<a[^>]+data-qa="serp-item__title"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
          let m;
          let count = 0;
          const seenIds = new Set();
          while ((m = vacancyRegex.exec(html)) !== null && count < 8) {
            const rawHref = m[1].split('?')[0];
            if (rawHref.includes('adsrv.hh.ru')) continue;
            const hhIdMatch = rawHref.match(/\/vacancy\/(\d+)/);
            if (!hhIdMatch) continue;
            const numId = hhIdMatch[1];
            if (seenIds.has(numId)) continue;
            seenIds.add(numId);

            const rawTitle = m[2].replace(/<[^>]+>/g, '').trim();
            if (!isStrictVacancyPost(rawTitle, '')) continue;

            const canonicalUrl = `https://hh.ru/vacancy/${numId}`;
            const { directionId, subTrackId } = detectVacancyTrack(rawTitle);
            count++;

            parsed.push({
              id: `hh-${numId}`,
              companyId: emp.companyId,
              company: normalizeKnownCompanyName(emp.company || 'IT-Компания (hh.ru)'),
              title: normalizeVacancyTitle(rawTitle, '', emp.company),
              salary: 'По договорённости',
              format: 'Удаленно',
              location: emp.defaultCity ? `${emp.defaultCity} / Удаленно` : 'Москва / Удаленно',
              channel: 'hh.ru',
              sourceChannel: 'hh.ru',
              directionId,
              subTrackId,
              url: canonicalUrl,
              applyUrl: canonicalUrl,
              publishedAt: new Date().toISOString(),
              description: `Открытая позиция на HeadHunter: ${rawTitle}.`,
              tags: [emp.company || 'hh.ru', subTrackId.toUpperCase(), 'hh.ru'],
              sourceType: 'portal',
              isActive: true,
            });
          }
          if (count > 0) {
            console.log(`[Parser] hh.ru (${emp.company || 'IT поиск'}) — спарсено ${count} прямых вакансий`);
          }
        }
      } catch (err) {
        console.warn(`[Parser] Ошибка парсинга hh.ru (${emp.id}):`, err.message);
      }
    })
  );

  return parsed;
}

/**
 * Fetch company-specific vacancies from all sources (channels, career sites, database)
 */
export async function fetchCompanyVacancies(companyId) {
  const allList = await getActiveInternships();
  return allList.filter((item) => {
    if (item.companyId === companyId) return true;
    const comp = findCompanyByQuery(item.company);
    return comp && comp.id === companyId;
  });
}

// In-memory cache for active internships to prevent hammering Supabase on every message/command
let cachedActiveInternships = null;
let lastInternshipsCacheTime = 0;
const INTERNSHIPS_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL

export function invalidateInternshipsCache() {
  cachedActiveInternships = null;
  lastInternshipsCacheTime = 0;
}

/**
 * Fetch active internships combining Supabase data with fallback to curated database
 */
export async function getActiveInternships(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedActiveInternships && now - lastInternshipsCacheTime < INTERNSHIPS_CACHE_TTL_MS) {
    return cachedActiveInternships;
  }

  // In test mode, return curated database immediately to prevent network stalls and timeouts
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    cachedActiveInternships = ALL_INTERNSHIPS;
    lastInternshipsCacheTime = Date.now();
    return ALL_INTERNSHIPS;
  }

  try {
    const { data, error } = await supabase
      .from('internships')
      .select('*')
      .order('published_at', { ascending: false });

    if (!error && Array.isArray(data) && data.length > 0) {
      const parseArray = (val, fallback) => {
        if (Array.isArray(val)) return val;
        if (typeof val === 'string') {
          try {
            if (val.startsWith('[')) return JSON.parse(val);
            return val.split(',').map((s) => s.trim()).filter(Boolean);
          } catch {
            return [val];
          }
        }
        return fallback;
      };

      const mapped = data
        .filter(
          (item) =>
            isStrictVacancyPost(item.title || '', item.description || '') &&
            isVacancyActive(item) &&
            isDirectVacancyUrl(item.source_url || item.url)
        )
        .map((item) => {
          const comp = findCompanyByQuery(item.company) || {};
          const cleanCompany = comp.name || normalizeKnownCompanyName(item.company);
          const rawUrl = item.source_url || item.url;
          const directionId = item.direction || item.direction_id || 'backend';
          const subTrackId = item.sub_track || item.sub_track_id || 'python';
          const directUrl = resolveApplyUrl(rawUrl, cleanCompany, item.source_name, directionId, subTrackId);
          const parsedTg = parseTelegramSource(item.source_name, cleanCompany);
          const verifiedChannel = parsedTg.channelHandle;
          const postUrl = parsedTg.postUrl || (/^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(directUrl) ? directUrl : undefined);
          return {
            id: String(item.id),
            companyId: comp.id || item.company_id || 'other',
            company: cleanCompany,
            title: normalizeVacancyTitle(item.title, item.description || '', cleanCompany),
            salary: formatSalary(item.salary),
            format: item.format || 'Удаленно',
            location: item.city || item.location || 'Москва / Удаленно',
            channel: verifiedChannel,
            sourceChannel: verifiedChannel,
            sourcePostUrl: postUrl,
            postUrl,
            directionId,
            subTrackId,
            url: directUrl,
            applyUrl: directUrl,
            sourceType: item.source_type || (String(item.source_name || '').startsWith('@') ? 'telegram' : 'portal'),
            description: item.description || '',
            tags: parseArray(item.tags, [cleanCompany, 'Стажировка']).filter(
              (t) => !['telegram', 'телеграм', 'тг', 'tg'].includes(String(t || '').toLowerCase().trim())
            ),
          };
        });

      cachedActiveInternships = mapped;
      lastInternshipsCacheTime = Date.now();
      return mapped;
    }
  } catch (err) {
    console.warn('[Parser] Ошибка чтения из Supabase, используем ALL_INTERNSHIPS:', err.message);
  }

  cachedActiveInternships = ALL_INTERNSHIPS.filter((i) => isVacancyActive(i));
  lastInternshipsCacheTime = Date.now();
  return cachedActiveInternships;
}

/**
 * Automated tracking & channels/sites parsing module
 * Parses Telegram channels and career sites/APIs, runs live HTTP URL verification
 * & anti-fake cleanup, purges dead rows from Supabase, and notifies subscribers.
 */
export async function scanChannelsAndSyncSupabase(notifySubscribers = true) {
  console.log(`[Parser] ⚡ Запуск полного сканирования ${ALL_TARGET_TG_CHANNELS.length} Telegram-каналов и ${CAREER_WEBSITES_DATA.length} сайтов...`);
  const isTestMode = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

  // 1. Sequential execution of Telegram channel parsing and career website parsing (avoids connection-pool contention)
  const tgPosts = isTestMode ? [] : await parseTelegramChannels();
  const sitePosts = isTestMode ? SEED_INTERNSHIPS.slice(0, 8) : await parseCareerWebsites();
  const newlyParsed = [...tgPosts, ...sitePosts];

  console.log(`[Parser] Спарсено: TG каналы = ${tgPosts.length}, Карьерные сайты/API = ${sitePosts.length}`);

  // 2. Deduplicate candidates before live URL verification
  const seenUrls = new Set();
  const seenTitles = new Set();
  const candidates = [];

  for (const item of newlyParsed) {
    if (!isStrictVacancyPost(item.title || '', item.description || '') || !isVacancyActive(item)) {
      continue;
    }
    const resolvedUrl = resolveApplyUrl(item.url || item.applyUrl, item.company, item.channel, item.directionId, item.subTrackId);
    if (!isDirectVacancyUrl(resolvedUrl)) {
      continue;
    }
    const urlKey = resolvedUrl.toLowerCase();
    const titleKey = `${item.company}_${item.title}`.toLowerCase();
    const isTgPostUrl = /^https?:\/\/t\.me\/[a-z0-9_]+\/\d+$/i.test(urlKey);
    const dedupeUrlKey = isTgPostUrl ? `${urlKey}::${titleKey}` : urlKey;
    if (!seenUrls.has(dedupeUrlKey) && !seenTitles.has(titleKey)) {
      seenUrls.add(dedupeUrlKey);
      seenTitles.add(titleKey);
      candidates.push({
        ...item,
        salary: formatSalary(item.salary),
        url: resolvedUrl,
        applyUrl: resolvedUrl,
      });
    }
  }

  // 3. Live HTTP verification & schema.org enrichment (skipped bulk fetch in VITEST test mode for speed)
  let verifiedItems = [];

  if (isTestMode) {
    verifiedItems = candidates.map((c) => ({ ...c, isVerified: true, verifiedAt: new Date().toISOString() }));
  } else {
    // Round-robin helper so no single TG channel (e.g. young_june) or website crowds out others
    const selectBalanced = (list, keyFn, limit) => {
      const buckets = new Map();
      const sorted = [...list].sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());
      for (const item of sorted) {
        const k = keyFn(item) || 'other';
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(item);
      }
      const picked = [];
      const keys = [...buckets.keys()];
      let round = 0;
      while (picked.length < limit) {
        let addedAny = false;
        for (const k of keys) {
          const arr = buckets.get(k);
          if (round < arr.length) {
            picked.push(arr[round]);
            addedAny = true;
            if (picked.length >= limit) break;
          }
        }
        if (!addedAny) break;
        round++;
      }
      return picked;
    };

    const officialTgCandidates = candidates.filter(
      (c) => c.sourceType === 'telegram' && (c.companyId !== 'aggregator' || (c.url || '').includes('t.me/'))
    );
    const officialTgIds = new Set(officialTgCandidates.map((i) => i.id));
    const aggTgCandidates = selectBalanced(
      candidates.filter((c) => c.sourceType === 'telegram' && !officialTgIds.has(c.id)),
      (c) => (c.sourceChannel || c.channel || '').toLowerCase(),
      Math.max(24, 48 - Math.min(officialTgCandidates.length, 28))
    );
    const tgCandidates = [...officialTgCandidates.slice(0, 28), ...aggTgCandidates];

    const officialEmployerPrograms = candidates
      .filter((c) => c.sourceType !== 'telegram' && ['tbank', 'yandex', 't1', 'kontur'].includes(c.companyId))
      .slice(0, 40);
    const officialIds = new Set(officialEmployerPrograms.map((i) => i.id));
    const otherWebCandidates = selectBalanced(
      candidates.filter((c) => c.sourceType !== 'telegram' && !officialIds.has(c.id)),
      (c) => (c.sourceChannel || c.channel || 'web').toLowerCase(),
      24
    );
    const webCandidates = [...officialEmployerPrograms, ...otherWebCandidates];

    const orderedCandidates = [];
    const maxLen = Math.max(tgCandidates.length, webCandidates.length);
    for (let k = 0; k < maxLen; k++) {
      if (webCandidates[k]) orderedCandidates.push(webCandidates[k]);
      if (tgCandidates[k]) orderedCandidates.push(tgCandidates[k]);
    }

    console.log(`[Verifier] 🔍 Живая HTTP-проверка ${orderedCandidates.length} ссылок (TG: ${tgCandidates.length}, Сайты и Компании: ${webCandidates.length})...`);
    const BATCH_SIZE = 6;
    for (let i = 0; i < orderedCandidates.length; i += BATCH_SIZE) {
      const batch = orderedCandidates.slice(i, i + BATCH_SIZE);
      const checks = await Promise.all(batch.map((item) => verifyVacancyUrlLive(item)));
      for (let j = 0; j < batch.length; j++) {
        const res = checks[j];
        if (res.ok) {
          const item = batch[j];
          verifiedItems.push({
            ...item,
            ...(res.enriched || {}),
            isVerified: true,
            isActive: true,
          });
        } else {
          console.log(`[Verifier] ❌ Отсеяна битая/архивная вакансия "${batch[j].title}" (${res.reason}): ${batch[j].url}`);
        }
      }
      if (i + BATCH_SIZE < orderedCandidates.length) {
        await new Promise((r) => setTimeout(r, 180));
      }
    }
    console.log(`[Verifier] ✅ Проверено и допущено на сайт: ${verifiedItems.length} из ${orderedCandidates.length} живых вакансий!`);
  }

  // Post-verification deduplication (catches reposts after normalization)
  const finalSeenUrls = new Set();
  const finalSeenTitles = new Set();
  const allToSync = [];
  for (const rawItem of verifiedItems) {
    const cleanCompany = normalizeKnownCompanyName(rawItem.company, 'IT-Компания');
    const cleanTitle = normalizeVacancyTitle(rawItem.title || '', rawItem.description || '', cleanCompany);
    const cleanTags = (Array.isArray(rawItem.tags) ? rawItem.tags : []).filter(
      (t) => !['telegram', 'телеграм', 'тг', 'tg'].includes(String(t || '').toLowerCase().trim())
    );
    const item = {
      ...rawItem,
      company: cleanCompany,
      title: cleanTitle,
      tags: cleanTags,
    };
    if (!isStrictVacancyPost(item.title || '', item.description || '') || !isVacancyActive(item)) {
      continue;
    }
    const uKey = (item.url || item.applyUrl || '').toLowerCase();
    const tKey = `${item.company}_${item.title}`.toLowerCase().replace(/\s+/g, ' ').trim();
    const isTgPost = /^https?:\/\/t\.me\/[a-z0-9_]+\/\d+$/i.test(uKey);
    const dedupeUKey = isTgPost ? `${uKey}::${tKey}` : uKey;
    if (!finalSeenUrls.has(dedupeUKey) && !finalSeenTitles.has(tKey)) {
      finalSeenUrls.add(dedupeUKey);
      finalSeenTitles.add(tKey);
      allToSync.push(item);
    }
  }

  // 4. Sync with Supabase + Cleanup stale/fake/broken rows!
  let savedCount = 0;
  try {
    if (supabase && !isTestMode && allToSync.length > 0) {
      // Purge stale/broken/duplicate records from Supabase before upserting fresh live ones
      const hasFreshTelegram = allToSync.some((i) => i.sourceType === 'telegram');
      const hasFreshNonTelegram = allToSync.some((i) => i.sourceType !== 'telegram');
      const { data: existingRows } = await supabase.from('internships').select('id, source_url, title, source_type');
      if (Array.isArray(existingRows) && existingRows.length > 0) {
        const freshIds = new Set(allToSync.map((i) => i.id));
        const idsToDelete = existingRows
          .filter((row) => {
            if (!isDirectVacancyUrl(row.source_url)) return true;
            // Preserve valid existing rows when a channel/site group failed to fetch due to temporary network timeouts
            if (row.source_type === 'telegram' && !hasFreshTelegram) return false;
            if (row.source_type !== 'telegram' && !hasFreshNonTelegram) return false;
            // Remove old static seeds / random-suffix HH duplicates unless verified in current scan
            if (row.id.startsWith('int-') || row.id.startsWith('bot-') || row.id.startsWith('site-')) {
              return !freshIds.has(row.id);
            }
            if (/^hh-\d+-[a-z0-9]{5}$/i.test(row.id) && !freshIds.has(row.id)) return true;
            // Remove any previously synced item that just failed live verification or dropped off live feed
            if (!freshIds.has(row.id)) return true;
            return false;
          })
          .map((r) => r.id);

        if (idsToDelete.length > 0) {
          const { error: delErr } = await supabase.from('internships').delete().in('id', idsToDelete);
          if (delErr) {
            console.warn('[Verifier] Предупреждение при очистке устаревших записей:', delErr.message);
          } else {
            console.log(`[Verifier] 🧹 Удалено ${idsToDelete.length} устаревших/невалидных/фейковых записей из Supabase!`);
          }
        }
      }

      const rows = allToSync.map((item) => {
        const enrichedTags = Array.isArray(item.tags) ? [...item.tags] : [];
        if (item.recruitmentType === 'scheduled' && item.applicationDeadline) {
          const deadlineTag = item.applicationDeadline.startsWith('до ')
            ? `Набор ${item.applicationDeadline}`
            : `Набор до ${item.applicationDeadline}`;
          if (!enrichedTags.includes(deadlineTag)) enrichedTags.push(deadlineTag);
        } else if (item.recruitmentType === 'constant' && !enrichedTags.includes('Постоянный набор')) {
          enrichedTags.push('Постоянный набор');
        }

        let storedSourceName = item.channel;
        if (item.sourceType === 'telegram') {
          const postRef = item.sourcePostUrl || item.postUrl || '';
          const m = postRef.match(/t\.me\/([a-zA-Z0-9_]+)\/(\d+)/i);
          if (m) {
            storedSourceName = `@${m[1]}/${m[2]}`;
          }
        }

        return {
          id: item.id,
          title: item.title,
          company: item.company,
          direction: item.directionId,
          sub_track: item.subTrackId,
          format: item.format,
          city: item.location || 'Москва / Удаленно',
          salary: item.salary,
          source_type: item.sourceType || 'telegram',
          source_name: storedSourceName,
          source_url: item.url,
          description: item.description,
          tags: enrichedTags,
          published_at: item.publishedAt || new Date().toISOString(),
        };
      });

      const { error } = await supabase.from('internships').upsert(rows, { onConflict: 'id' });
      if (error) {
        console.warn('[Parser] Предупреждение при записи в Supabase:', error.message);
      } else {
        savedCount = rows.length;
        invalidateInternshipsCache();
        console.log(`[Parser] ✅ Успешно синхронизировано ${savedCount} проверенных вакансий в Supabase internships`);
      }
    } else {
      savedCount = allToSync.length;
      invalidateInternshipsCache();
      console.log(`[Parser] ✅ Успешно синхронизировано ${savedCount} вакансий (Test/Dry mode)`);
    }
  } catch (err) {
    console.warn('[Parser] Исключение при синхронизации Supabase:', err.message);
  }

  // 4. Match subscribers from `public.tg_subscriptions` and send notifications
  let sentPushesTg = 0;
  let sentPushesVk = 0;
  if (notifySubscribers && BOT_TOKEN && !isTestMode) {
    try {
      let subs = [];
      if (supabase) {
        const { data, error } = await supabase
          .from('tg_subscriptions')
          .select('*')
          .eq('is_active', true);
        if (!error && Array.isArray(data)) {
          subs = data;
        }
      }
      if (subs.length === 0 && tgSubscribers.size > 0) {
        subs = Array.from(tgSubscribers.values()).filter((s) => s.is_active);
      }

      // Filter out VK subscribers to prevent sending Telegram messages to VK IDs
      const tgSubs = subs.filter((s) => !String(s.chat_id).startsWith('vk_'));

      if (tgSubs.length > 0) {
        console.log(`[Parser] Найдено ${tgSubs.length} активных Telegram-подписчиков для рассылки.`);

        for (const sub of tgSubs) {
          const subDirs = Array.isArray(sub.directions) ? sub.directions : [];
          const subTracks = Array.isArray(sub.sub_tracks) ? sub.sub_tracks : [];

          const matching = allToSync.filter((v) => {
            if (subDirs.length === 0 && subTracks.length === 0) return true;
            return subDirs.includes(v.directionId) || (subDirs.length === 0 && subTracks.includes(v.subTrackId));
          });

          let sentForSub = 0;
          for (const item of matching) {
            if (sentForSub >= 2) break;
            const key = `${sub.chat_id}_${item.id}`;
            if (notifiedKeys.has(key)) continue;

            const srcCat = getVacancySourceCategoryBot(item);
            const sourceChannel = item.sourceChannel || item.channel || (srcCat === 'telegram' ? 'Telegram-канал' : 'Сайт работодателя');
            const directApplyUrl = item.applyUrl || item.url || WEBAPP_URL;
            const tgPostUrl =
              item.sourcePostUrl && item.sourcePostUrl.includes('t.me/')
                ? item.sourcePostUrl
                : directApplyUrl.includes('t.me/')
                ? directApplyUrl
                : '';

            const deadlineLine =
              item.recruitmentType === 'scheduled' && item.applicationDeadline
                ? `\nНабор: ${item.applicationDeadline}`
                : '';
            const pushText =
              `<b>Новая стажировка</b> · ${item.company}\n\n` +
              `<b>${normalizeVacancyTitle(item.title, '', item.company)}</b>\n` +
              `${item.salary} · ${formatLocation(item)}${deadlineLine}\n` +
              `Источник: <code>${sourceChannel}</code>`;

            const linkRow = [];
            if (srcCat === 'telegram' && tgPostUrl) {
              linkRow.push({ text: 'К посту в TG →', url: tgPostUrl });
              if (directApplyUrl && directApplyUrl !== tgPostUrl && !directApplyUrl.includes('t.me/')) {
                linkRow.push({ text: 'Сайт', url: directApplyUrl });
              }
            } else {
              linkRow.push({
                text: srcCat === 'hh' ? 'Открыть на hh.ru' : srcCat === 'habr' ? 'На Хабр Карьере' : 'Открыть вакансию →',
                url: directApplyUrl,
              });
            }

            const sendRes = await callTelegram('sendMessage', {
              chat_id: sub.chat_id,
              text: pushText,
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [
                  [
                    {
                      text: 'Открыть в приложении',
                      web_app: { url: `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}vacancyId=${item.id}` },
                    },
                  ],
                  linkRow,
                  [
                    { text: 'Стажировки', callback_data: 'vacancies:all' },
                    { text: 'Уведомления', callback_data: 'notify:menu' },
                  ],
                ],
              },
            });

            if (sendRes.ok) {
              notifiedKeys.add(key);
              sentForSub++;
              sentPushesTg++;
              console.log(`[Parser] Пуш отправлен подписчику ${sub.chat_id} (${item.company})`);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[Parser] Ошибка рассылки уведомлений Telegram:', err.message);
    }
  }

  // 5. Match and notify subscribers in VK (full parity with Telegram using allToSync)
  if (notifySubscribers && !isTestMode) {
    try {
      const { notifyVkSubscribers, syncSubscribersFromVkConversations, VK_BOT_TOKEN } = await import('./vk_bot.mjs');
      if (VK_BOT_TOKEN || process.env.VK_BOT_TOKEN || process.env.VK_GROUP_TOKEN) {
        await syncSubscribersFromVkConversations().catch(() => {});
      }
      const vkCandidates = allToSync;
      sentPushesVk = await notifyVkSubscribers(vkCandidates);
      if (sentPushesVk > 0) {
        console.log(`[Parser] ✅ Отправлено ${sentPushesVk} уведомлений подписчикам в VK.`);
      }
    } catch (err) {
      console.error('[Parser] ❌ Ошибка рассылки уведомлений ВКонтакте:', err.message);
    }
  }

  const sentPushes = sentPushesTg + sentPushesVk;

  // Update in-memory scan statistics
  LAST_SCAN_STATUS.lastScanAt = new Date().toISOString();
  LAST_SCAN_STATUS.channelsChecked = ALL_TARGET_TG_CHANNELS.length;
  LAST_SCAN_STATUS.websitesChecked = CAREER_WEBSITES_DATA.length;
  LAST_SCAN_STATUS.parsedCount = newlyParsed.length;
  LAST_SCAN_STATUS.savedCount = savedCount;
  LAST_SCAN_STATUS.sentPushesTg = sentPushesTg;
  LAST_SCAN_STATUS.sentPushesVk = sentPushesVk;
  LAST_SCAN_STATUS.sentPushes = sentPushes;
  LAST_SCAN_STATUS.totalActive = allToSync.length;

  return {
    savedCount,
    sentPushes,
    sentPushesTg,
    sentPushesVk,
    channelsChecked: ALL_TARGET_TG_CHANNELS.length,
    websitesChecked: CAREER_WEBSITES_DATA.length,
    parsedCount: newlyParsed.length,
    totalActive: allToSync.length,
    newlyParsed,
    vacancies: allToSync,
  };
}

// In-memory subscribers store for Telegram push notifications (offline fallback)
export const tgSubscribers = new Map();
export const tgUserPrefsStore = new Map();

/**
 * Send a new message or edit an existing inline message smoothly in place
 */
async function sendOrEditTelegram(chatId, text, replyMarkup, messageId = null, extraParams = {}) {
  if (messageId) {
    const editRes = await callTelegram('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    if (editRes.ok || String(editRes.description || '').includes('message is not modified')) {
      return editRes;
    }
  }
  return callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    ...extraParams,
  });
}

/**
 * Build consistent persistent reply keyboard for Telegram chat
 */
export function getMainTgReplyKeyboard(webAppUrl = WEBAPP_URL) {
  return {
    keyboard: [
      [{ text: 'Стажировки' }, { text: 'Компании' }],
      [{ text: 'Уведомления' }, { text: 'Открыть IT-Старт', web_app: { url: webAppUrl } }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

/**
 * Read Telegram user preferences (active or muted) from memory/Supabase
 */
export async function getTgUserPrefs(chatId, fallbackMeta = {}) {
  const id = String(chatId);
  if (tgUserPrefsStore.has(id)) {
    return tgUserPrefsStore.get(id);
  }

  if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    try {
      const { data, error } = await supabase
        .from('tg_subscriptions')
        .select('*')
        .eq('chat_id', id)
        .maybeSingle();
      if (!error && data) {
        const prefs = {
          chat_id: id,
          username: data.username || fallbackMeta.username || '',
          first_name: data.first_name || fallbackMeta.first_name || 'Пользователь Telegram',
          directions: Array.isArray(data.directions) ? data.directions : [...ALL_DIRECTION_IDS],
          sub_tracks: Array.isArray(data.sub_tracks) ? data.sub_tracks : [],
          is_active: Boolean(data.is_active),
          updated_at: data.updated_at || new Date().toISOString(),
        };
        tgUserPrefsStore.set(id, prefs);
        if (prefs.is_active) tgSubscribers.set(id, prefs);
        else tgSubscribers.delete(id);
        return prefs;
      }
    } catch {}
  }

  if (tgSubscribers.has(id)) {
    const sub = tgSubscribers.get(id);
    tgUserPrefsStore.set(id, sub);
    return sub;
  }

  const defaults = {
    chat_id: id,
    username: fallbackMeta.username || '',
    first_name: fallbackMeta.first_name || 'Пользователь Telegram',
    directions: [...ALL_DIRECTION_IDS],
    sub_tracks: ALL_DIRECTION_IDS.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []),
    is_active: false,
    updated_at: new Date().toISOString(),
  };
  return defaults;
}

/**
 * Get all active Telegram subscribers (with Supabase fetch & in-memory fallback)
 */
export async function getTgSubscribers() {
  if (tgSubscribers.size === 0 && supabase && process.env.NODE_ENV !== 'test') {
    try {
      const { data, error } = await supabase.from('tg_subscriptions').select('*').eq('is_active', true);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (!String(row.chat_id).startsWith('vk_')) {
            const sub = {
              chat_id: String(row.chat_id),
              username: row.username || '',
              first_name: row.first_name || 'Пользователь Telegram',
              directions: Array.isArray(row.directions) ? row.directions : [...ALL_DIRECTION_IDS],
              sub_tracks: Array.isArray(row.sub_tracks) ? row.sub_tracks : [],
              is_active: true,
              updated_at: row.updated_at || new Date().toISOString(),
            };
            tgSubscribers.set(String(row.chat_id), sub);
            tgUserPrefsStore.set(String(row.chat_id), sub);
          }
        }
      }
    } catch {}
  }
  return Array.from(tgSubscribers.values()).filter((s) => s.is_active);
}

/**
 * Register or update a Telegram subscriber in Supabase & memory
 */
export async function registerTgSubscriber(chatId, meta = {}) {
  const id = String(chatId);
  const existing = tgUserPrefsStore.get(id) || tgSubscribers.get(id);
  const isActive = meta.is_active !== undefined ? Boolean(meta.is_active) : true;
  const directions = Array.isArray(meta.directions)
    ? meta.directions
    : existing?.directions?.length
    ? existing.directions
    : [...ALL_DIRECTION_IDS];
  const subTracks = Array.isArray(meta.sub_tracks)
    ? meta.sub_tracks
    : directions.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []);

  const sub = {
    chat_id: id,
    username: meta.username || existing?.username || '',
    first_name: meta.first_name || existing?.first_name || 'Пользователь Telegram',
    directions,
    sub_tracks: subTracks,
    is_active: isActive,
    updated_at: new Date().toISOString(),
  };

  tgUserPrefsStore.set(id, sub);
  if (isActive) {
    tgSubscribers.set(id, sub);
  } else {
    tgSubscribers.delete(id);
  }

  try {
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
      const { error } = await supabase.from('tg_subscriptions').upsert(sub, { onConflict: 'chat_id' });
      if (error) {
        console.warn('[Telegram Bot] Ошибка сохранения подписчика в Supabase:', error.message);
      } else {
        console.log(`[Telegram Bot] ✅ Профиль ${id} (@${sub.username || 'unknown'}) синхронизирован (push=${isActive})`);
      }
    }
  } catch (err) {
    console.warn('[Telegram Bot] Исключение при сохранении подписчика в Supabase:', err.message);
  }

  return sub;
}

/**
 * Unregister a Telegram subscriber (disables pushes while keeping direction preferences)
 */
export async function unregisterTgSubscriber(chatId) {
  const id = String(chatId);
  const existing = tgUserPrefsStore.get(id) || tgSubscribers.get(id);
  const nowIso = new Date().toISOString();
  tgSubscribers.delete(id);
  tgUserPrefsStore.set(id, {
    chat_id: id,
    username: existing?.username || '',
    first_name: existing?.first_name || 'Пользователь Telegram',
    directions: Array.isArray(existing?.directions) ? existing.directions : [...ALL_DIRECTION_IDS],
    sub_tracks: Array.isArray(existing?.sub_tracks)
      ? existing.sub_tracks
      : ALL_DIRECTION_IDS.flatMap((d) => DIRECTION_SUBTRACK_MAP[d] || []),
    is_active: false,
    updated_at: nowIso,
  });

  try {
    if (supabase && process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
      const { error } = await supabase
        .from('tg_subscriptions')
        .update({ is_active: false, updated_at: nowIso })
        .eq('chat_id', id);
      if (error) {
        console.warn('[Telegram Bot] Ошибка отключения подписки в Supabase:', error.message);
        return false;
      }
    }
    return true;
  } catch (err) {
    console.warn('[Telegram Bot] Исключение при отключении подписки в Supabase:', err.message);
    return false;
  }
}

/**
 * Return current runtime status of Telegram Bot
 */
export function getTgBotStatus() {
  return {
    bot: 'IT-Старт Telegram Бот',
    username: BOT_USERNAME,
    status: BOT_TOKEN ? 'active' : 'fallback',
    mode: BOT_TOKEN ? 'live' : 'fallback',
    uptime: process.uptime(),
    commandsCount: 12,
    subscribersCount: tgSubscribers.size,
    port: PORT,
    renderUrl: RENDER_URL,
    channelsCount: ALL_TARGET_TG_CHANNELS.length,
    websitesCount: CAREER_WEBSITES_DATA.length,
    companiesCount: COMPANIES_DATA.length,
    lastScanAt: LAST_SCAN_STATUS.lastScanAt,
    lastActive: new Date().toISOString(),
  };
}

export const DEADLINE_REMINDER_DAYS = [7, 3, 1, 0];
export const REMINDERS_SYSTEM_KEY = '__sys_deadline_reminders__';
export const sentDeadlineReminders = new Set();

export function clearDeadlineRemindersCache() {
  sentDeadlineReminders.clear();
}

function escapeTgHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const RU_MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export function parseDeadlineCalendarYmd(dateStr) {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;

  const calendarMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:$|T(?:00:00:00|12:00:00|20:59:59|23:59:59)(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$)/i
  );
  if (calendarMatch) {
    return `${calendarMatch[1]}-${calendarMatch[2]}-${calendarMatch[3]}`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;

  const msk = new Date(parsed.getTime() + 3 * 3600 * 1000);
  const y = msk.getUTCFullYear();
  const m = String(msk.getUTCMonth() + 1).padStart(2, '0');
  const d = String(msk.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDaysLeftToDeadline(deadlineDateStr, now = new Date()) {
  const ymd = parseDeadlineCalendarYmd(deadlineDateStr);
  if (!ymd) return null;

  const [y, m, d] = ymd.split('-').map(Number);
  const nowMsk = new Date(now.getTime() + 3 * 3600 * 1000);
  const todayUtc = Date.UTC(nowMsk.getUTCFullYear(), nowMsk.getUTCMonth(), nowMsk.getUTCDate());
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / 86400000);
}

export function formatDeadlineHumanRu(deadlineDateStr) {
  const ymd = parseDeadlineCalendarYmd(deadlineDateStr);
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return `${d} ${RU_MONTHS_GENITIVE[m - 1] || ''} ${y}`.trim();
}

function getDeadlineBadgeText(daysLeft) {
  if (daysLeft === 0) return 'Дедлайн сегодня';
  if (daysLeft === 1) return 'Дедлайн завтра';
  if (daysLeft === 3) return 'Осталось 3 дня';
  if (daysLeft === 7) return 'Через 7 дней';
  return `Осталось ${daysLeft} дн.`;
}

export function formatDeadlineReminderText(app, daysLeft, isHtml = true) {
  const badge = getDeadlineBadgeText(daysLeft);
  const company = String(app?.company || 'Компания').trim() || 'Компания';
  const cleanTitle = normalizeVacancyTitle(app?.title || '', '', company) || String(app?.title || 'Стажировка');
  const humanDate = formatDeadlineHumanRu(app?.deadlineDate || '');
  const action = String(app?.deadlineAction || '').trim();

  if (isHtml) {
    return (
      `<b>Напоминание о дедлайне</b> · ${escapeTgHtml(badge)}\n\n` +
      `<b>${escapeTgHtml(company)}</b> — ${escapeTgHtml(cleanTitle)}\n` +
      `Срок: <b>${escapeTgHtml(humanDate)}</b>` +
      (action ? `\nЧто сделать: ${escapeTgHtml(action)}` : '')
    );
  }

  return (
    `Напоминание о дедлайне · ${badge}\n\n` +
    `${company} — ${cleanTitle}\n` +
    `Срок: ${humanDate}` +
    (action ? `\nЧто сделать: ${action}` : '')
  );
}

function decodeApplicationsFromSavedInternships(savedInternships) {
  if (!Array.isArray(savedInternships)) return [];
  const apps = [];
  for (const rawItem of savedInternships) {
    if (typeof rawItem !== 'string' || !rawItem.startsWith('__app__:')) continue;
    try {
      const parsed = JSON.parse(rawItem.slice('__app__:'.length));
      if (parsed && parsed.vacancyId) {
        apps.push(parsed);
      }
    } catch {}
  }
  return apps;
}

export async function getUserApplicationsFromSupabase(userKey) {
  const key = String(userKey || '').trim();
  if (!key || !supabase || process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return [];
  }
  try {
    const { data, error } = await supabase
      .from('user_progress')
      .select('saved_internships')
      .eq('user_key', key)
      .maybeSingle();
    if (error || !data) return [];
    return decodeApplicationsFromSavedInternships(data.saved_internships);
  } catch {
    return [];
  }
}

export async function getUserUpcomingDeadlines(userKey, now = new Date(), appsOverride = null) {
  const apps = Array.isArray(appsOverride) ? appsOverride : await getUserApplicationsFromSupabase(userKey);
  const upcoming = [];
  for (const app of apps) {
    if (!app?.deadlineDate || app.status === 'offer' || app.status === 'rejected') continue;
    const daysLeft = computeDaysLeftToDeadline(app.deadlineDate, now);
    if (daysLeft === null || daysLeft < 0) continue;
    upcoming.push({
      ...app,
      daysLeft,
      humanDate: formatDeadlineHumanRu(app.deadlineDate),
      ymd: parseDeadlineCalendarYmd(app.deadlineDate),
    });
  }
  upcoming.sort((a, b) => a.daysLeft - b.daysLeft);
  return upcoming;
}

async function loadSentDeadlineReminders() {
  if (!supabase || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  try {
    const { data, error } = await supabase
      .from('user_progress')
      .select('saved_internships')
      .eq('user_key', REMINDERS_SYSTEM_KEY)
      .maybeSingle();
    if (!error && data && Array.isArray(data.saved_internships)) {
      for (const item of data.saved_internships) {
        if (typeof item === 'string' && item.startsWith('rem:')) {
          sentDeadlineReminders.add(item);
        }
      }
    }
  } catch (err) {
    console.warn('[Deadline Reminders] Не удалось загрузить историю напоминаний:', err.message);
  }
}

async function persistSentDeadlineReminders() {
  if (!supabase || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  try {
    const keys = Array.from(sentDeadlineReminders).slice(-500);
    const { error } = await supabase.from('user_progress').upsert(
      {
        user_key: REMINDERS_SYSTEM_KEY,
        completed_nodes: [],
        completed_questions: [],
        saved_internships: keys,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_key' }
    );
    if (error) {
      console.warn('[Deadline Reminders] Ошибка сохранения истории напоминаний:', error.message);
    }
  } catch (err) {
    console.warn('[Deadline Reminders] Исключение при сохранении истории напоминаний:', err.message);
  }
}

export async function checkAndSendDeadlineReminders(options = {}) {
  const { rows = null, now = new Date(), sendTg = null, sendVk = null } = options;
  let targetRows = rows;

  if (targetRows === null) {
    if (!supabase || process.env.NODE_ENV === 'test' || process.env.VITEST) {
      return { checkedUsers: 0, checkedDeadlines: 0, sentTg: 0, sentVk: 0, sentTotal: 0, reminders: [] };
    }
    await loadSentDeadlineReminders();
    try {
      const { data, error } = await supabase
        .from('user_progress')
        .select('user_key, saved_internships');
      if (error || !Array.isArray(data)) {
        if (error) console.warn('[Deadline Reminders] Ошибка чтения user_progress:', error.message);
        return { checkedUsers: 0, checkedDeadlines: 0, sentTg: 0, sentVk: 0, sentTotal: 0, reminders: [] };
      }
      targetRows = data;
    } catch (err) {
      console.warn('[Deadline Reminders] Исключение при чтении user_progress:', err.message);
      return { checkedUsers: 0, checkedDeadlines: 0, sentTg: 0, sentVk: 0, sentTotal: 0, reminders: [] };
    }
  }

  let checkedUsers = 0;
  let checkedDeadlines = 0;
  let sentTg = 0;
  let sentVk = 0;
  const reminders = [];

  for (const row of targetRows) {
    const userKey = String(row?.user_key || '').trim();
    if (!userKey || userKey === REMINDERS_SYSTEM_KEY || userKey === 'anonymous' || userKey.toLowerCase().includes('test')) {
      continue;
    }

    let platform = '';
    let targetId = '';
    const vkMatch = userKey.match(/^vk_(\d+)$/i);
    if (/^\d+$/.test(userKey)) {
      platform = 'tg';
      targetId = userKey;
    } else if (vkMatch) {
      platform = 'vk';
      targetId = vkMatch[1];
    } else {
      continue;
    }

    const apps = decodeApplicationsFromSavedInternships(row?.saved_internships);
    checkedUsers++;

    for (const app of apps) {
      if (!app?.deadlineDate || app.status === 'offer' || app.status === 'rejected') continue;
      checkedDeadlines++;

      const daysLeft = computeDaysLeftToDeadline(app.deadlineDate, now);
      const ymd = parseDeadlineCalendarYmd(app.deadlineDate);
      if (daysLeft === null || !ymd || !DEADLINE_REMINDER_DAYS.includes(daysLeft)) continue;

      const appId = String(app.vacancyId || app.id || app.title || 'app').slice(0, 64);
      const remKey = `rem:${userKey}:${appId}:${ymd}:${daysLeft}`;
      if (sentDeadlineReminders.has(remKey)) continue;

      const text = formatDeadlineReminderText(app, daysLeft, platform === 'tg');
      const directUrl =
        app.sourceType === 'telegram' && app.sourcePostUrl
          ? app.sourcePostUrl
          : app.applyUrl || '';

      let ok = false;
      try {
        if (platform === 'tg') {
          if (typeof sendTg === 'function') {
            const res = await sendTg(targetId, text, app, daysLeft);
            ok = res !== false && res?.ok !== false;
          } else if (BOT_TOKEN) {
            const appsUrl = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tab=applications&tg_chat_id=${targetId}#tg_chat_id=${targetId}`;
            const res = await callTelegram('sendMessage', {
              chat_id: targetId,
              text,
              parse_mode: 'HTML',
              disable_web_page_preview: true,
              reply_markup: {
                inline_keyboard: [
                  [{ text: 'Открыть отклики', web_app: { url: appsUrl } }],
                  [
                    { text: 'Мои дедлайны', callback_data: 'deadlines' },
                    ...(directUrl ? [{ text: 'К вакансии', url: directUrl }] : []),
                  ],
                ],
              },
            });
            ok = Boolean(res?.ok);
          }
        } else if (platform === 'vk') {
          if (typeof sendVk === 'function') {
            const res = await sendVk(targetId, text, app, daysLeft);
            ok = res !== false && res?.ok !== false;
          } else {
            const { sendVkNotification, createVkKeyboard, VK_APP_ID, VK_BOT_TOKEN } = await import('./vk_bot.mjs');
            const vkToken = VK_BOT_TOKEN || process.env.VK_BOT_TOKEN || process.env.VK_GROUP_TOKEN || '';
            if (vkToken) {
              const keyboard = createVkKeyboard({
                inline: true,
                buttons: [
                  [{ label: 'Открыть в Mini App', app_id: VK_APP_ID }],
                  [
                    { label: 'Мои дедлайны', payload: { cmd: 'deadlines' }, color: 'primary' },
                    ...(directUrl ? [{ label: 'К вакансии', link: directUrl }] : []),
                  ],
                ],
              });
              const res = await sendVkNotification(targetId, text, { keyboard, checkPermission: false }, vkToken);
              ok = Boolean(res?.ok);
            }
          }
        }
      } catch (err) {
        console.warn(`[Deadline Reminders] Ошибка отправки (${platform}:${targetId}):`, err.message);
      }

      if (ok) {
        sentDeadlineReminders.add(remKey);
        if (platform === 'tg') sentTg++;
        else sentVk++;
        reminders.push({ platform, userKey, targetId, appId, ymd, daysLeft, remKey });
      }
    }
  }

  if (sentTg + sentVk > 0 && rows === null) {
    await persistSentDeadlineReminders();
  }

  return {
    checkedUsers,
    checkedDeadlines,
    sentTg,
    sentVk,
    sentTotal: sentTg + sentVk,
    reminders,
  };
}

export async function sendDeadlines(chatId, messageId = null) {
  const items = await getUserUpcomingDeadlines(String(chatId));
  const appsUrl = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tab=applications&tg_chat_id=${chatId}#tg_chat_id=${chatId}`;

  let text = '';
  if (items.length === 0) {
    text =
      `<b>Мои дедлайны</b>\n\n` +
      `Активных дедлайнов пока нет.\n` +
      `Откройте отклики в приложении и нажмите «Добавить дедлайн» — бот напомнит за 7, 3, 1 день и в день сдачи.`;
  } else {
    text = `<b>Мои дедлайны</b> · ${items.length}\n\n`;
    items.slice(0, 10).forEach((item, idx) => {
      const cleanTitle = normalizeVacancyTitle(item.title || '', '', item.company || '') || item.title || 'Стажировка';
      const badge = getDeadlineBadgeText(item.daysLeft);
      const action = String(item.deadlineAction || '').trim();
      text += `${idx + 1}. <b>${escapeTgHtml(item.company || 'Компания')}</b> — ${escapeTgHtml(cleanTitle)}\n`;
      text += `   ${escapeTgHtml(item.humanDate)} · ${escapeTgHtml(badge)}\n`;
      if (action) {
        text += `   ${escapeTgHtml(action)}\n`;
      }
      text += '\n';
    });
    text += `Напоминания приходят автоматически: за 7, 3, 1 день и в день дедлайна.`;
  }

  const keyboard = {
    inline_keyboard: [
      [{ text: 'Открыть отклики', web_app: { url: appsUrl } }],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Уведомления', callback_data: 'notify:menu' },
      ],
    ],
  };

  await sendOrEditTelegram(chatId, text, keyboard, messageId);
  return { ok: true, type: 'deadlines', count: items.length, chatId };
}

/**
 * Handle incoming user messages
 */
export async function handleMessage(msg) {
  const chatId = msg.chat?.id || msg.from?.id;
  const textRaw = (msg.text || '').trim();
  const firstName = msg.from?.first_name || 'Разработчик';
  const username = msg.from?.username || '';

  if (!chatId) return { ok: false, error: 'Missing chat_id' };

  console.log(`[Message] От @${username || chatId}: "${textRaw}"`);

  const textLower = textRaw.toLowerCase();
  const textClean = textLower.replace(/[!.,?]+$/g, '').trim();
  const strippedText = textLower.replace(/^[\p{Extended_Pictographic}\p{Emoji}\p{Symbol}\s_.-]+/u, '').replace(/[!.,?]+$/g, '').trim();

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

  // Support numeric menu shortcuts (1..10) matching VK bot main menu
  const numMatch = textClean.match(/^(?:\[(\d+)\]|(\d+)\.?)$/);
  const num = numMatch ? parseInt(numMatch[1] || numMatch[2], 10) : null;
  if (num !== null && num >= 1 && num <= 10) {
    if (num === 1) return sendVacancies(chatId, 'all');
    if (num === 2) return sendCompanies(chatId);
    if (num === 3) return sendRoadmaps(chatId);
    if (num === 4) return sendQuestions(chatId);
    if (num === 5) return sendNotificationSettings(chatId, { first_name: firstName, username });
    if (num === 6) return sendSite(chatId);
    if (num === 7) return sendStatus(chatId);
    if (num === 8) return sendHelp(chatId);
    if (num === 9) return sendId(chatId, firstName, username);
    if (num === 10) return runManualScan(chatId);
  }

  // 1. /start command, greetings & main menu
  if (
    textClean === '/start' ||
    textClean.startsWith('/start ') ||
    strippedText === 'старт' ||
    strippedText === 'начать' ||
    strippedText === 'меню' ||
    strippedText === 'главное меню' ||
    strippedText === 'привет' ||
    strippedText === 'hello' ||
    isGreeting
  ) {
    const startArg = textClean.startsWith('/start ') ? textClean.slice(7).trim() : '';
    const isAuthOnlyStart = startArg === 'auth' || startArg.startsWith('auth_');
    const isNotificationsStart = startArg === 'notifications' || startArg === 'notify' || startArg === 'settings';

    const existingPrefs = await getTgUserPrefs(chatId, { username, first_name: firstName });
    const isKnownUser = tgUserPrefsStore.has(String(chatId));

    const targetIsActive = isKnownUser
      ? existingPrefs.is_active
      : !isAuthOnlyStart;

    const syncedSub = await registerTgSubscriber(chatId, {
      username,
      first_name: firstName,
      directions: isKnownUser ? existingPrefs.directions : undefined,
      sub_tracks: isKnownUser ? existingPrefs.sub_tracks : undefined,
      is_active: targetIsActive,
    });

    const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&tg_username=${encodeURIComponent(username || '')}&tg_first_name=${encodeURIComponent(firstName || '')}&subscribed=${syncedSub.is_active ? '1' : '0'}#tg_chat_id=${chatId}`;

    if (isNotificationsStart) {
      return sendNotificationSettings(chatId, { first_name: firstName, username });
    }

    if (isAuthOnlyStart) {
      const authText =
        `<b>Вход в IT-Старт</b> · ${firstName}\n\n` +
        `ID: <code>${chatId}</code> · Уведомления: ${syncedSub.is_active ? 'включены' : 'выключены'}\n` +
        `Откройте приложение ниже — избранное, отклики и прогресс сохранятся.`;

      await callTelegram('sendMessage', {
        chat_id: chatId,
        text: authText,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } }],
            [
              { text: 'Войти в браузере', url: webAppUrlWithParams },
              {
                text: syncedSub.is_active ? '🔔 Уведомления: вкл' : '🔔 Подписаться на уведомления',
                callback_data: 'notify:menu',
              },
            ],
          ],
        },
      });
      return { ok: true, type: 'start', authOnly: true, chatId, replyText: authText };
    }

    const welcomeText =
      `<b>IT-Старт</b> · Привет, ${firstName}\n\n` +
      `Стажировки и Junior-вакансии с сайтов компаний, hh.ru, Хабра и Telegram-каналов.\n` +
      `Уведомления: ${syncedSub.is_active ? 'включены' : 'выключены'} · ID <code>${chatId}</code>\n` +
      `Переключить подписку и выбрать направления можно кнопкой ниже или командой /notifications.`;

    const keyboard = {
      inline_keyboard: [
        [
          {
            text: 'Открыть IT-Старт',
            web_app: { url: webAppUrlWithParams },
          },
        ],
        [
          { text: 'Стажировки', callback_data: 'vacancies:all' },
          { text: 'Компании', callback_data: 'companies' },
        ],
        [
          { text: 'Дедлайны', callback_data: 'deadlines' },
          {
            text: syncedSub.is_active ? '🔔 Уведомления: вкл' : '🔔 Подписаться на уведомления',
            callback_data: 'notify:menu',
          },
        ],
      ],
    };

    await callTelegram('sendMessage', {
      chat_id: chatId,
      text: welcomeText,
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });
    return { ok: true, type: 'start', chatId, replyText: welcomeText };
  }

  // 1.5 /notifications or /settings or «🔔 Уведомления»
  if (
    textClean === '/notifications' ||
    textClean === '/settings' ||
    textClean === '/notify' ||
    strippedText === 'уведомления' ||
    strippedText === 'настроить уведомления' ||
    strippedText === 'настройки уведомлений' ||
    strippedText === 'настройки'
  ) {
    return sendNotificationSettings(chatId, { first_name: firstName, username });
  }

  // 1.6 /deadlines or «дедлайны» / «отклики»
  if (
    textClean === '/deadlines' ||
    strippedText === 'дедлайны' ||
    strippedText === 'мои дедлайны' ||
    strippedText === 'отклики' ||
    strippedText === 'мои отклики' ||
    strippedText === 'напоминания'
  ) {
    return sendDeadlines(chatId);
  }

  // 2. /subscribe command
  if (
    textClean === '/subscribe' ||
    textClean.startsWith('/subscribe ') ||
    strippedText === 'подписка' ||
    strippedText === 'подписаться' ||
    strippedText === 'подписаться на уведомления' ||
    strippedText === 'включить уведомления'
  ) {
    return sendSubscribe(chatId, firstName, username);
  }

  // 3. /unsubscribe command
  if (
    textClean === '/unsubscribe' ||
    textClean.startsWith('/unsubscribe ') ||
    strippedText === 'отписаться' ||
    strippedText === 'отписаться от уведомлений' ||
    strippedText === 'отписка' ||
    strippedText === 'отключить уведомления' ||
    strippedText === 'выключить уведомления'
  ) {
    await unregisterTgSubscriber(chatId);
    await callTelegram('sendMessage', {
      chat_id: chatId,
      text:
        `<b>Уведомления отключены</b>\n\n` +
        `Направления и история сохранены. Включить пуши обратно можно в любой момент.`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Включить обратно', callback_data: 'notify:toggle' },
            { text: 'Стажировки', callback_data: 'vacancies:all' },
          ],
          [
            {
              text: 'Открыть IT-Старт',
              web_app: {
                url: `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=0#tg_chat_id=${chatId}`,
              },
            },
          ],
        ],
      },
    });
    return { ok: true, type: 'unsubscribe', chatId };
  }

  // 4. /id or /myid command
  if (
    textClean === '/id' ||
    textClean === '/myid' ||
    strippedText === 'id' ||
    strippedText === 'мой id' ||
    strippedText === 'chat_id' ||
    strippedText === 'айди'
  ) {
    return sendId(chatId, firstName, username);
  }

  // 5. /vacancies or /internships or «стажировки» or «вакансии»
  if (
    textClean === '/vacancies' ||
    textClean.startsWith('/vacancies ') ||
    textClean === '/internships' ||
    textClean.startsWith('/internships ') ||
    strippedText === 'стажировки' ||
    strippedText === 'вакансии' ||
    strippedText === 'каталог'
  ) {
    const parts = textRaw.split(/\s+/);
    if (parts.length > 1 && textRaw.startsWith('/')) {
      const arg = parts.slice(1).join(' ').trim().toLowerCase();
      const matchedComp = findCompanyByQuery(arg);
      const matchedDir = resolveDirectionByQuery(arg);
      if (matchedComp) {
        return sendCompanyVacancies(chatId, matchedComp.id);
      }
      if (matchedDir) {
        return sendVacancies(chatId, matchedDir);
      }
      return sendVacancies(chatId, arg);
    }
    return sendVacancies(chatId, 'all');
  }

  // 6. Direct direction commands (/frontend, /backend, «фронтенд», «бэкенд», etc.)
  const directDirMatch = resolveDirectionByQuery(textClean);
  if (directDirMatch) {
    return sendVacancies(chatId, directDirMatch);
  }

  // 7. /companies or «компании» or «работодатели»
  if (
    textClean === '/companies' ||
    strippedText === 'компании' ||
    strippedText === 'работодатели' ||
    strippedText === 'список компаний'
  ) {
    return sendCompanies(chatId);
  }

  // 8. /company_<id> shortcut commands
  const companyCmdMatch = textClean.match(/^\/company_([a-zA-Z0-9]+)/);
  if (companyCmdMatch) {
    const targetCompanyId = companyCmdMatch[1].toLowerCase();
    return sendCompanyVacancies(chatId, targetCompanyId);
  }

  // 9. /roadmaps or «роадмапы» or «дорожные карты»
  if (
    textClean === '/roadmaps' ||
    strippedText === 'роадмапы' ||
    strippedText === 'роадмап' ||
    strippedText === 'дорожные карты' ||
    strippedText === 'план обучения'
  ) {
    return sendRoadmaps(chatId);
  }

  // 10. /questions or /quiz or /trainer or «вопросы» or «тренажёр» or «тренажер» or «собеседование»
  if (
    textClean === '/questions' ||
    textClean === '/quiz' ||
    textClean === '/trainer' ||
    strippedText === 'вопросы' ||
    strippedText === 'тренажёр' ||
    strippedText === 'тренажер' ||
    strippedText === 'собеседование' ||
    strippedText === 'интервью'
  ) {
    return sendQuestions(chatId);
  }

  // 11. /scan, /track, /parse, or /sync or «сканировать», «скан», «парсинг», «синхронизация»
  if (
    textClean === '/scan' ||
    textClean === '/sync' ||
    textClean === '/parse' ||
    textClean === '/track' ||
    strippedText === 'сканировать' ||
    strippedText === 'скан' ||
    strippedText === 'парсинг' ||
    strippedText === 'синхронизация' ||
    strippedText === 'обновить'
  ) {
    return runManualScan(chatId);
  }

  // 12. /status or «статус» or «состояние»
  if (
    textClean === '/status' ||
    strippedText === 'статус' ||
    strippedText === 'состояние' ||
    strippedText === 'сервер'
  ) {
    return sendStatus(chatId);
  }

  // 13. /site, /web, /app or «сайт», «веб», «открыть сайт», «платформа»
  if (
    textClean === '/site' ||
    textClean === '/web' ||
    textClean === '/app' ||
    strippedText === 'сайт' ||
    strippedText === 'веб' ||
    strippedText === 'платформа' ||
    strippedText.includes('открыть сайт') ||
    strippedText.includes('веб-версия')
  ) {
    return sendSite(chatId);
  }

  // 14. /vk or «вк» or «вконтакте»
  if (
    textClean === '/vk' ||
    textClean === 'вк' ||
    textClean === 'вконтакте' ||
    textClean === 'vk bot'
  ) {
    const text =
      `<b>IT-Старт во ВКонтакте</b>\n\n` +
      `• Бот ВК: https://vk.com/im?sel=-242573933\n` +
      `• VK Mini App: https://vk.com/app54857681\n` +
      `• Сайт: ${PUBLIC_WEB_URL}`;

    await callTelegram('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Бот ВКонтакте', url: 'https://vk.com/im?sel=-242573933' },
            { text: 'VK Mini App', url: 'https://vk.com/app54857681' },
          ],
          [
            { text: 'Стажировки', callback_data: 'vacancies:all' },
            { text: 'Сайт', url: PUBLIC_WEB_URL },
          ],
        ],
      },
    });
    return { ok: true, type: 'vk', chatId };
  }

  // 15. /tg or /telegram
  if (
    textClean === '/tg' ||
    textClean === '/telegram' ||
    textClean === 'тг' ||
    textClean === 'телеграм' ||
    textClean === 'telegram'
  ) {
    const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;
    const text =
      `<b>IT-Старт в Telegram</b> · @${BOT_USERNAME}\n\n` +
      `• Приложение прямо в мессенджере\n` +
      `• Уведомления о новых вакансиях по направлениям\n` +
      `• Сайт: ${PUBLIC_WEB_URL}`;
    await callTelegram('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Открыть приложение', web_app: { url: webAppUrlWithParams } }],
          [
            { text: 'Стажировки', callback_data: 'vacancies:all' },
            { text: 'Сайт', url: PUBLIC_WEB_URL },
          ],
        ],
      },
    });
    return { ok: true, type: 'tg', chatId };
  }

  // 16. /help or «помощь» or «справка»
  if (
    textClean === '/help' ||
    strippedText === 'помощь' ||
    strippedText === 'справка' ||
    strippedText === 'команды'
  ) {
    return sendHelp(chatId);
  }

  // 17. Direct company name lookup («т1», «директум», «контур», «яндекс», etc.)
  const matchedCompany = findCompanyByQuery(textClean) || findCompanyByQuery(textLower);
  if (matchedCompany) {
    return sendCompanyVacancies(chatId, matchedCompany.id);
  }

  // 18. Default response
  const defaultText =
    `Не понял запрос «${textRaw.slice(0, 35)}»\n\n` +
    `Выберите раздел ниже или напишите название компании (например: Яндекс, Т-Банк, Контур).`;

  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text: defaultText,
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
        ],
        [
          { text: 'Стажировки', callback_data: 'vacancies:all' },
          { text: 'Компании', callback_data: 'companies' },
          { text: 'Помощь', callback_data: 'help' },
        ],
      ],
    },
  });
  return { ok: true, type: 'unknown', chatId };
}

/**
 * Build compact inline keyboard for in-bot notification setup
 */
export function buildTgNotificationKeyboard(chatId, prefs = {}) {
  const selected = new Set(Array.isArray(prefs.directions) ? prefs.directions : []);
  const isActive = Boolean(prefs.is_active);
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=${isActive ? '1' : '0'}#tg_chat_id=${chatId}`;
  const dirBtn = (id) => ({
    text: `${selected.has(id) ? '✓' : '·'} ${SHORT_DIRECTION_LABELS[id] || id}`,
    callback_data: `notify:dir:${id}`,
  });

  return {
    inline_keyboard: [
      [
        {
          text: isActive ? '🔕 Отписаться от уведомлений' : '🔔 Подписаться на уведомления',
          callback_data: 'notify:toggle',
        },
      ],
      [dirBtn('frontend'), dirBtn('backend'), dirBtn('mobile')],
      [dirBtn('data_science'), dirBtn('qa'), dirBtn('devops')],
      [
        { text: 'Выбрать все', callback_data: 'notify:all' },
        { text: 'Сбросить', callback_data: 'notify:clear' },
      ],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
      ],
    ],
  };
}

/**
 * Interactive notification configurator inside Telegram bot
 */
export async function sendNotificationSettings(chatId, fallbackMeta = {}, messageId = null) {
  let prefs = await getTgUserPrefs(chatId, fallbackMeta);
  if (!tgUserPrefsStore.has(String(chatId))) {
    prefs = await registerTgSubscriber(chatId, {
      username: fallbackMeta.username || prefs.username || '',
      first_name: fallbackMeta.first_name || prefs.first_name || 'Разработчик',
      directions: prefs.directions,
      sub_tracks: prefs.sub_tracks,
      is_active: false,
    });
  }

  const selectedDirs = Array.isArray(prefs.directions) ? prefs.directions : [];
  const selectedNames = selectedDirs.map((id) => SHORT_DIRECTION_LABELS[id]).filter(Boolean);
  const statusLine = prefs.is_active ? '<b>включены</b>' : '<b>отключены</b>';

  const text =
    `<b>Уведомления</b> · ${statusLine}\n\n` +
    `Направления (${selectedDirs.length}/${ALL_DIRECTION_IDS.length}): ${
      selectedNames.length > 0 ? selectedNames.join(' · ') : 'не выбраны'
    }\n` +
    `Отмечайте треки ниже — настройки сохраняются сразу.` +
    (prefs.is_active && selectedDirs.length === 0
      ? `\n\nВыберите хотя бы одно направление.`
      : '');

  await sendOrEditTelegram(chatId, text, buildTgNotificationKeyboard(chatId, prefs), messageId);
  return { ok: true, type: 'notifications', chatId, prefs };
}

/**
 * Send subscription confirmation and link to notification configurator
 */
export async function sendSubscribe(chatId, firstName = 'Разработчик', username = '') {
  const existingPrefs = await getTgUserPrefs(chatId, { username, first_name: firstName });
  const hasSavedDirs = tgUserPrefsStore.has(String(chatId)) && Array.isArray(existingPrefs.directions);
  const sub = await registerTgSubscriber(chatId, {
    username,
    first_name: firstName,
    directions: hasSavedDirs ? existingPrefs.directions : [...ALL_DIRECTION_IDS],
    is_active: true,
  });
  const selectedNames = (sub.directions || []).map((id) => SHORT_DIRECTION_LABELS[id]).filter(Boolean);
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&tg_username=${encodeURIComponent(username || '')}&tg_first_name=${encodeURIComponent(firstName || '')}&subscribed=1#tg_chat_id=${chatId}`;
  const text =
    `<b>Уведомления включены</b>\n\n` +
    `Направления: ${selectedNames.length > 0 ? selectedNames.join(' · ') : 'все'}\n` +
    `ID: <code>${chatId}</code>`;

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Настроить направления', callback_data: 'notify:menu' },
          { text: 'Выключить', callback_data: 'notify:toggle' },
        ],
        [
          { text: 'Стажировки', callback_data: 'vacancies:all' },
          { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
        ],
      ],
    },
  });
  return { ok: true, type: 'subscribe', chatId };
}

/**
 * Send user Telegram Chat ID and details
 */
export async function sendId(chatId, firstName = 'Разработчик', username = '') {
  const prefs = await getTgUserPrefs(chatId, { first_name: firstName, username });
  const text =
    `<b>Профиль IT-Старт</b> · ${firstName}${username ? ` (@${username})` : ''}\n\n` +
    `Telegram ID: <code>${chatId}</code>\n` +
    `Уведомления: ${prefs.is_active ? 'включены' : 'отключены'}`;

  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&tg_username=${encodeURIComponent(username || '')}&tg_first_name=${encodeURIComponent(firstName || '')}&subscribed=${prefs.is_active ? '1' : '0'}#tg_chat_id=${chatId}`;

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
        ],
        [
          { text: 'Уведомления', callback_data: 'notify:menu' },
          { text: 'Стажировки', callback_data: 'vacancies:all' },
        ],
      ],
    },
  });
  return { ok: true, type: 'id', chatId };
}

/**
 * Send vacancies list with clean layout and expandable filters
 */
export async function sendVacancies(chatId, filter = 'all', page = 0, sourceFilter = 'all', messageId = null) {
  const allList = await getActiveInternships();
  const normalizedFilter = String(filter || 'all').toLowerCase();
  const normalizedSource = ['official', 'hh', 'habr', 'telegram'].includes(String(sourceFilter || 'all').toLowerCase())
    ? String(sourceFilter).toLowerCase()
    : 'all';

  let list = allList;
  let titlePrefix = 'Актуальные стажировки';

  const dirMatch = normalizedFilter !== 'all' ? resolveDirectionByQuery(normalizedFilter) : null;
  const companyMatch =
    normalizedFilter !== 'all' &&
    normalizedFilter !== 'fintech' &&
    normalizedFilter !== 'it' &&
    !dirMatch
      ? COMPANIES_DATA.find((c) => c.id === normalizedFilter) || findCompanyByQuery(normalizedFilter)
      : null;

  if (normalizedFilter === 'fintech') {
    list = list.filter((i) => getCompanySegmentBot(i.company || i.companyId) === 'fintech');
    titlePrefix = 'Финтех-стажировки';
  } else if (normalizedFilter === 'it') {
    list = list.filter((i) => getCompanySegmentBot(i.company || i.companyId) === 'it');
    titlePrefix = 'Стажировки в IT-компаниях';
  } else if (dirMatch) {
    list = list.filter((i) => (i.directionId || '').toLowerCase() === dirMatch);
    titlePrefix = DIRECTION_TITLES[dirMatch] || dirMatch;
  } else if (companyMatch) {
    list = list.filter((i) => i.companyId === companyMatch.id || findCompanyByQuery(i.company)?.id === companyMatch.id);
    titlePrefix = companyMatch.name;
  } else if (normalizedFilter !== 'all') {
    list = list.filter(
      (i) =>
        (i.directionId || '').toLowerCase() === normalizedFilter ||
        (i.title || '').toLowerCase().includes(normalizedFilter) ||
        (i.company || '').toLowerCase().includes(normalizedFilter) ||
        (i.tags || []).some((t) => t.toLowerCase().includes(normalizedFilter))
    );
    titlePrefix = `Поиск «${filter}»`;
  }

  if (normalizedSource !== 'all') {
    list = list.filter((i) => getVacancySourceCategoryBot(i) === normalizedSource);
  }

  const sourceTitleMap = {
    all: 'Все источники',
    official: 'Официальные сайты',
    hh: 'hh.ru',
    habr: 'Хабр Карьера',
    telegram: 'Telegram-каналы',
  };

  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(Number(page) || 0, totalPages - 1));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);

  let text = `<b>${titlePrefix}</b> · ${list.length}\n`;
  text += `${normalizedSource !== 'all' ? `${sourceTitleMap[normalizedSource]} · ` : ''}Стр. ${safePage + 1} из ${totalPages}\n\n`;

  if (slice.length === 0) {
    text += `По выбранному фильтру пока ничего нет. Нажмите «Фильтры» ниже.`;
  } else {
    slice.forEach((item, idx) => {
      const globalNum = safePage * pageSize + idx + 1;
      const applyUrl = item.applyUrl || item.url || PUBLIC_WEB_URL;
      const webAppVacancyUrl = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}vacancyId=${item.id}`;
      const salaryFormatted = formatSalary(item.salary);
      const loc = formatLocation(item);
      const srcCat = getVacancySourceCategoryBot(item);
      const tgPostUrl =
        item.sourcePostUrl && item.sourcePostUrl.includes('t.me/')
          ? item.sourcePostUrl
          : applyUrl.includes('t.me/')
          ? applyUrl
          : '';
      const deadlinePart =
        item.recruitmentType === 'scheduled' && item.applicationDeadline
          ? ` · ${item.applicationDeadline}`
          : '';
      const cleanTitle = normalizeVacancyTitle(item.title || '', item.description || '', item.company);
      const linkUrl = srcCat === 'telegram' && tgPostUrl ? tgPostUrl : applyUrl;
      const linkLabel = srcCat === 'telegram' && tgPostUrl ? 'К посту в TG →' : 'Открыть вакансию →';

      text += `<b>${globalNum}. ${item.company}</b> — ${cleanTitle}\n`;
      text += `${salaryFormatted} · ${loc}${deadlinePart}\n`;
      text += `<a href="${linkUrl}">${linkLabel}</a> · <a href="${webAppVacancyUrl}">В приложении</a>\n\n`;
    });
  }

  text = text.trimEnd();
  if (text.length > 3900) {
    text = text.slice(0, 3850) + '\n\n<i>Полный список — в приложении</i>';
  }

  const prefs = await getTgUserPrefs(chatId);
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=${prefs.is_active ? '1' : '0'}#tg_chat_id=${chatId}`;

  const rows = [];
  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) {
      navRow.push({ text: '←', callback_data: `vac:${normalizedFilter}:${normalizedSource}:${safePage - 1}` });
    }
    navRow.push({ text: `${safePage + 1} / ${totalPages}`, callback_data: 'notify:noop' });
    if (safePage < totalPages - 1) {
      navRow.push({ text: '→', callback_data: `vac:${normalizedFilter}:${normalizedSource}:${safePage + 1}` });
    }
    rows.push(navRow);
  }

  rows.push([
    { text: 'Фильтры', callback_data: `vacfilters:${normalizedFilter}:${normalizedSource}` },
    { text: 'Компании', callback_data: 'companies:edit' },
    { text: 'Приложение', web_app: { url: webAppUrlWithParams } },
  ]);

  if (normalizedFilter !== 'all' || normalizedSource !== 'all') {
    rows.push([{ text: 'Сбросить фильтры', callback_data: 'vac:all:all:0' }]);
  }

  await sendOrEditTelegram(chatId, text, { inline_keyboard: rows }, messageId);
  return { ok: true, type: 'vacancies', chatId, filter: normalizedFilter, sourceFilter: normalizedSource, page: safePage, count: list.length };
}

/**
 * Compact filter picker sub-screen for Telegram vacancies
 */
export async function sendVacancyFilters(chatId, filter = 'all', sourceFilter = 'all', messageId = null) {
  const f = String(filter || 'all').toLowerCase();
  const s = String(sourceFilter || 'all').toLowerCase();

  const text =
    `<b>Фильтры стажировок</b>\n\n` +
    `Направление / компания: <code>${f}</code>\n` +
    `Источник: <code>${s}</code>`;

  const fBtn = (label, nextF) => ({
    text: f === nextF ? `✓ ${label}` : label,
    callback_data: `vac:${nextF}:${s}:0`,
  });
  const sBtn = (label, nextS) => ({
    text: s === nextS ? `✓ ${label}` : label,
    callback_data: `vac:${f}:${nextS}:0`,
  });

  const rows = [
    [fBtn('Frontend', 'frontend'), fBtn('Backend', 'backend'), fBtn('Mobile', 'mobile')],
    [fBtn('DS / ML', 'data_science'), fBtn('QA', 'qa'), fBtn('DevOps', 'devops')],
    [fBtn('Все', 'all'), fBtn('Финтех', 'fintech'), fBtn('IT-компании', 'it')],
    [sBtn('Все ист.', 'all'), sBtn('Оф. сайты', 'official'), sBtn('Telegram', 'telegram')],
    [sBtn('hh.ru', 'hh'), sBtn('Хабр Карьера', 'habr')],
    [{ text: '← К стажировкам', callback_data: `vac:${f}:${s}:0` }],
  ];

  await sendOrEditTelegram(chatId, text, { inline_keyboard: rows }, messageId);
  return { ok: true, type: 'vacfilters', chatId, filter: f, sourceFilter: s };
}

/**
 * Send monitored companies overview (minimalist)
 */
export async function sendCompanies(chatId, messageId = null) {
  const allList = await getActiveInternships();
  const countFor = (compId) =>
    allList.filter((i) => i.companyId === compId || findCompanyByQuery(i.company)?.id === compId).length;

  const fintechCompanies = COMPANIES_DATA.filter((c) => getCompanySegmentBot(c.name) === 'fintech');
  const itCompanies = COMPANIES_DATA.filter((c) => getCompanySegmentBot(c.name) !== 'fintech');

  let text = `<b>Компании</b> · ${COMPANIES_DATA.length}\n\n`;
  text += `<b>Финтех</b>\n`;
  fintechCompanies.forEach((c) => {
    text += `• ${c.name} — ${countFor(c.id)}\n`;
  });

  text += `\n<b>IT-компании</b>\n`;
  itCompanies.forEach((c) => {
    text += `• ${c.name} — ${countFor(c.id)}\n`;
  });

  const prefs = await getTgUserPrefs(chatId);
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=${prefs.is_active ? '1' : '0'}#tg_chat_id=${chatId}`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: `Т-Банк (${countFor('tbank')})`, callback_data: 'company:tbank' },
        { text: `Сбер (${countFor('sber')})`, callback_data: 'company:sber' },
        { text: `Яндекс (${countFor('yandex')})`, callback_data: 'company:yandex' },
      ],
      [
        { text: `Т1 (${countFor('t1')})`, callback_data: 'company:t1' },
        { text: `Контур (${countFor('kontur')})`, callback_data: 'company:kontur' },
        { text: `Ozon (${countFor('ozon')})`, callback_data: 'company:ozon' },
      ],
      [
        { text: `Directum (${countFor('directum')})`, callback_data: 'company:directum' },
        { text: `Авито (${countFor('avito')})`, callback_data: 'company:avito' },
        { text: `VK (${countFor('vk')})`, callback_data: 'company:vk' },
      ],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Приложение', web_app: { url: webAppUrlWithParams } },
      ],
    ],
  };

  await sendOrEditTelegram(chatId, text, keyboard, messageId);
  return { ok: true, type: 'companies', chatId, count: COMPANIES_DATA.length };
}

/**
 * Send vacancies and details for a specific company with pagination
 */
export async function sendCompanyVacancies(chatId, companyId, page = 0, messageId = null) {
  const company = COMPANIES_DATA.find((c) => c.id === companyId) || findCompanyByQuery(companyId);
  if (!company) {
    return sendCompanies(chatId, messageId);
  }

  const allList = await getActiveInternships();
  const list = allList.filter(
    (i) => i.companyId === company.id || findCompanyByQuery(i.company)?.id === company.id
  );

  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(Number(page) || 0, totalPages - 1));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);

  let text = `<b>${company.name}</b> · ${list.length}\n`;
  text += `${company.description}\n`;
  text += `Стр. ${safePage + 1} из ${totalPages}\n\n`;

  if (slice.length === 0) {
    text += `Открытых позиций сейчас нет — канал <code>${company.channel}</code> отслеживается автоматически.`;
  } else {
    slice.forEach((item, idx) => {
      const globalNum = safePage * pageSize + idx + 1;
      const applyUrl = item.applyUrl || item.url || PUBLIC_WEB_URL;
      const webAppVacancyUrl = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}vacancyId=${item.id}`;
      const salaryFormatted = formatSalary(item.salary);
      const loc = formatLocation(item);
      const srcCat = getVacancySourceCategoryBot(item);
      const tgPostUrl =
        item.sourcePostUrl && item.sourcePostUrl.includes('t.me/')
          ? item.sourcePostUrl
          : applyUrl.includes('t.me/')
          ? applyUrl
          : '';
      const deadlinePart =
        item.recruitmentType === 'scheduled' && item.applicationDeadline
          ? ` · ${item.applicationDeadline}`
          : '';
      const cleanTitle = normalizeVacancyTitle(item.title || '', item.description || '', company.name);
      const linkUrl = srcCat === 'telegram' && tgPostUrl ? tgPostUrl : applyUrl;
      const linkLabel = srcCat === 'telegram' && tgPostUrl ? 'К посту в TG →' : 'Открыть вакансию →';

      text += `<b>${globalNum}. ${cleanTitle}</b>\n`;
      text += `${salaryFormatted} · ${loc}${deadlinePart}\n`;
      text += `<a href="${linkUrl}">${linkLabel}</a> · <a href="${webAppVacancyUrl}">В приложении</a>\n\n`;
    });
  }

  text = text.trimEnd();
  const prefs = await getTgUserPrefs(chatId);
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=${prefs.is_active ? '1' : '0'}#tg_chat_id=${chatId}`;

  const inline_keyboard = [];
  if (totalPages > 1) {
    const nav = [];
    if (safePage > 0) nav.push({ text: '←', callback_data: `company:${company.id}:${safePage - 1}` });
    nav.push({ text: `${safePage + 1} / ${totalPages}`, callback_data: 'notify:noop' });
    if (safePage < totalPages - 1) nav.push({ text: '→', callback_data: `company:${company.id}:${safePage + 1}` });
    inline_keyboard.push(nav);
  }
  inline_keyboard.push([
    { text: '← Компании', callback_data: 'companies:edit' },
    { text: `Канал ${company.channel}`, url: company.channelUrl },
    { text: 'Приложение', web_app: { url: webAppUrlWithParams } },
  ]);

  await sendOrEditTelegram(chatId, text, { inline_keyboard }, messageId);
  return { ok: true, type: 'company_details', chatId, companyId: company.id, count: list.length, page: safePage };
}

/**
 * Trigger manual channels & career sites scan and report back
 */
export async function runManualScan(chatId) {
  await callTelegram('sendMessage', {
    chat_id: chatId,
    text: `<b>Сканирование запущено</b>\n\nПроверяем ${ALL_TARGET_TG_CHANNELS.length} каналов и ${CAREER_WEBSITES_DATA.length} сайтов...`,
    parse_mode: 'HTML',
  });

  const res = await scanChannelsAndSyncSupabase(true);

  const reportText =
    `<b>Сканирование завершено</b>\n\n` +
    `Каналов: ${res.channelsChecked} · Сайтов: ${res.websitesChecked}\n` +
    `Активных вакансий: <b>${res.totalActive}</b> (синхронизировано: ${res.savedCount})\n` +
    `Уведомлений отправлено: ${res.sentPushes}`;

  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Статус', callback_data: 'status' },
      ],
      [
        { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text: reportText,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'scan', chatId, result: res };
}

/**
 * Send full parser, bot, and sources status
 */
export async function sendStatus(chatId) {
  const uptimeMinutes = Math.floor(process.uptime() / 60);
  const uptimeHours = Math.floor(uptimeMinutes / 60);
  const uptimeFormatted = uptimeHours > 0 ? `${uptimeHours} ч ${uptimeMinutes % 60} мин` : `${uptimeMinutes} мин`;

  const statusText =
    `<b>Статус IT-Старт</b>\n\n` +
    `Бот: @${BOT_USERNAME} · VK: онлайн\n` +
    `Аптайм: ${uptimeFormatted}\n` +
    `Вакансий в базе: <b>${LAST_SCAN_STATUS.totalActive || 0}</b>\n` +
    `Источников: ${ALL_TARGET_TG_CHANNELS.length} TG-каналов · ${CAREER_WEBSITES_DATA.length} сайтов\n` +
    `Обновление: <code>${LAST_SCAN_STATUS.lastScanAt ? new Date(LAST_SCAN_STATUS.lastScanAt).toLocaleTimeString('ru-RU') : 'недавно'}</code>`;

  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: 'Обновить сейчас', callback_data: 'parse' },
        { text: 'Стажировки', callback_data: 'vacancies:all' },
      ],
      [
        { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text: statusText,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'status', chatId };
}

/**
 * Send roadmaps summary
 */
export async function sendRoadmaps(chatId) {
  const text =
    `<b>Роадмапы IT-Старт</b>\n\n` +
    `• Frontend — JS, TS, React, Vue, Angular\n` +
    `• Backend — Python, Go, Java, Node.js, SQL\n` +
    `• Mobile — Android, iOS, Flutter\n` +
    `• Data Science — Python, SQL, ML, LLM\n` +
    `• QA — Тест-дизайн, API, Playwright\n` +
    `• DevOps — Linux, Docker, CI/CD, Kubernetes\n\n` +
    `Интерактивное древо и прогресс в % доступны в приложении.`;

  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const keyboard = {
    inline_keyboard: [
      [
        {
          text: 'Открыть роадмапы',
          web_app: { url: webAppUrlWithParams },
        },
      ],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Тренажёр', callback_data: 'questions' },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'roadmaps', chatId };
}

/**
 * Send interview questions trainer overview
 */
export async function sendQuestions(chatId) {
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const text =
    `<b>Тренажёр собеседований</b>\n\n` +
    `55+ реальных вопросов по Frontend, Backend, Mobile, QA, DevOps и Data Science.\n` +
    `Флеш-карточки и режим проверки ответов доступны в приложении.`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: 'Открыть тренажёр', web_app: { url: webAppUrlWithParams } },
      ],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Роадмапы', callback_data: 'roadmaps' },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'questions', chatId };
}

/**
 * Send website & cross-platform apps links
 */
export async function sendSite(chatId) {
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const text =
    `<b>IT-Старт</b>\n\n` +
    `Веб-версия: ${PUBLIC_WEB_URL}\n` +
    `VK Mini App: https://vk.com/app54857681\n` +
    `Зеркало: ${GITHUB_PAGES_URL}`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: 'Открыть приложение', web_app: { url: webAppUrlWithParams } },
      ],
      [
        { text: 'Открыть сайт', url: PUBLIC_WEB_URL },
        { text: 'Стажировки', callback_data: 'vacancies:all' },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'site', chatId };
}

/**
 * Send help message
 */
export async function sendHelp(chatId) {
  const webAppUrlWithParams = `${WEBAPP_URL}${WEBAPP_URL.includes('?') ? '&' : '?'}tg_chat_id=${chatId}&subscribed=1#tg_chat_id=${chatId}`;

  const text =
    `<b>Команды @${BOT_USERNAME}</b>\n\n` +
    `/vacancies — каталог стажировок и фильтры\n` +
    `/companies — работодатели (Финтех и IT)\n` +
    `/deadlines — мои дедлайны и напоминания\n` +
    `/notifications — настройка уведомлений\n` +
    `/roadmaps — карты развития\n` +
    `/questions — тренажёр собеседований\n` +
    `/site — веб-платформа · /id — ваш профиль\n\n` +
    `Можно также написать название компании или трека: например <code>яндекс</code> или <code>frontend</code>.`;

  const keyboard = {
    inline_keyboard: [
      [
        { text: 'Открыть IT-Старт', web_app: { url: webAppUrlWithParams } },
      ],
      [
        { text: 'Стажировки', callback_data: 'vacancies:all' },
        { text: 'Компании', callback_data: 'companies' },
        { text: 'Уведомления', callback_data: 'notify:menu' },
      ],
    ],
  };

  await callTelegram('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  });

  return { ok: true, type: 'help', chatId };
}


export function getSubscriptionKeyboard(isSubscribed) {
  return [
    [{ text: '📋 Все вакансии', callback_data: 'vacancies:all' }],
    [{ text: isSubscribed ? '🔕 Настроить / Отписаться' : '🔔 Настроить уведомления', callback_data: 'notify:menu' }],
  ];
}

/**
 * Handle inline button callback queries
 */
export async function handleCallbackQuery(query) {
  const chatId = query.message?.chat?.id;
  const messageId = query.message?.message_id || null;
  const data = String(query.data || '');
  const meta = {
    username: query.from?.username || '',
    first_name: query.from?.first_name || 'Разработчик',
  };

  let answerText = '';

  if (!chatId) {
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id });
    return { ok: false, error: 'Missing chatId' };
  }

  if (data === 'notify:noop') {
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id });
    return { ok: true, type: 'noop', chatId };
  }

  if (data === 'notify:menu') {
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id });
    return sendNotificationSettings(chatId, meta, messageId);
  }

  if (data === 'notify:toggle') {
    const prefs = await getTgUserPrefs(chatId, meta);
    const nextActive = !prefs.is_active;
    if (nextActive) {
      const nextDirs =
        Array.isArray(prefs.directions) && prefs.directions.length > 0
          ? prefs.directions
          : [...ALL_DIRECTION_IDS];
      await registerTgSubscriber(chatId, {
        ...prefs,
        ...meta,
        directions: nextDirs,
        is_active: true,
      });
      answerText = '🔔 Вы подписались на уведомления!';
    } else {
      await unregisterTgSubscriber(chatId);
      answerText = '🔕 Уведомления отключены';
    }
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id, text: answerText });
    return sendNotificationSettings(chatId, meta, messageId);
  }

  if (data.startsWith('notify:dir:')) {
    const dirId = data.replace('notify:dir:', '').trim();
    const prefs = await getTgUserPrefs(chatId, meta);
    const currentSet = new Set(Array.isArray(prefs.directions) ? prefs.directions : []);
    if (currentSet.has(dirId)) {
      currentSet.delete(dirId);
      answerText = `Убрано: ${SHORT_DIRECTION_LABELS[dirId] || dirId}`;
    } else {
      currentSet.add(dirId);
      answerText = `Добавлено: ${SHORT_DIRECTION_LABELS[dirId] || dirId}`;
    }
    const nextDirs = ALL_DIRECTION_IDS.filter((id) => currentSet.has(id));
    await registerTgSubscriber(chatId, {
      ...prefs,
      ...meta,
      directions: nextDirs,
      is_active: prefs.is_active,
    });
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id, text: answerText });
    return sendNotificationSettings(chatId, meta, messageId);
  }

  if (data === 'notify:all') {
    const prefs = await getTgUserPrefs(chatId, meta);
    await registerTgSubscriber(chatId, {
      ...prefs,
      ...meta,
      directions: [...ALL_DIRECTION_IDS],
      is_active: prefs.is_active,
    });
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id, text: 'Выбраны все направления' });
    return sendNotificationSettings(chatId, meta, messageId);
  }

  if (data === 'notify:clear') {
    const prefs = await getTgUserPrefs(chatId, meta);
    await registerTgSubscriber(chatId, {
      ...prefs,
      ...meta,
      directions: [],
      sub_tracks: [],
      is_active: false,
    });
    await callTelegram('answerCallbackQuery', { callback_query_id: query.id, text: 'Направления сброшены, пуши приостановлены' });
    return sendNotificationSettings(chatId, meta, messageId);
  }

  await callTelegram('answerCallbackQuery', { callback_query_id: query.id });

  if (data.startsWith('vacfilters:')) {
    const [, filter = 'all', sourceFilter = 'all'] = data.split(':');
    return sendVacancyFilters(chatId, filter, sourceFilter, messageId);
  } else if (data.startsWith('vac:')) {
    const [, filter = 'all', sourceFilter = 'all', pageStr = '0'] = data.split(':');
    return sendVacancies(chatId, filter, Number(pageStr) || 0, sourceFilter, messageId);
  } else if (data === 'vacancies' || data === 'vacancies:all') {
    return sendVacancies(chatId, 'all', 0, 'all', messageId);
  } else if (data.startsWith('direction:') || data.startsWith('vacancies:direction:')) {
    const dirId = data.replace(/^vacancies:direction:/, '').replace(/^direction:/, '');
    return sendVacancies(chatId, dirId, 0, 'all', messageId);
  } else if (data.startsWith('vacancies:')) {
    const compId = data.replace('vacancies:', '');
    return sendVacancies(chatId, compId, 0, 'all', messageId);
  } else if (data === 'companies' || data === 'companies:edit') {
    return sendCompanies(chatId, data === 'companies:edit' ? messageId : null);
  } else if (data.startsWith('company:')) {
    const parts = data.split(':');
    const compId = parts[1] || '';
    const pageNum = Number(parts[2] || 0);
    return sendCompanyVacancies(chatId, compId, pageNum, messageId);
  } else if (data === 'scan' || data === 'parse' || data === 'sync') {
    return runManualScan(chatId);
  } else if (data === 'status') {
    return sendStatus(chatId);
  } else if (data === 'roadmaps') {
    return sendRoadmaps(chatId);
  } else if (data === 'help') {
    return sendHelp(chatId);
  } else if (data === 'questions') {
    return sendQuestions(chatId);
  } else if (data === 'site') {
    return sendSite(chatId);
  } else if (data === 'deadlines') {
    return sendDeadlines(chatId, messageId);
  } else if (data === 'subscribe') {
    return sendSubscribe(chatId, meta.first_name, meta.username);
  } else if (data === 'unsubscribe') {
    await unregisterTgSubscriber(chatId);
    return sendNotificationSettings(chatId, meta, messageId);
  }
}

let offset = 0;

/**
 * Main long polling loop
 */
async function pollUpdates() {
  console.log(`🚀 Бот @${BOT_USERNAME} успешно запущен в режиме Long Polling!`);
  console.log(`Нажмите Ctrl+C для остановки.\n`);

  // Ensure Telegram profile, menu button, and 5 clean commands match minimalist branding
  if (BOT_TOKEN) {
    callTelegram('setMyName', { name: 'IT-Старт' }).catch(() => {});
    callTelegram('setMyShortDescription', {
      short_description: 'IT-стажировки и Junior-вакансии · роадмапы и тренажёр собеседований',
    }).catch(() => {});
    callTelegram('setMyDescription', {
      description: 'Актуальные стажировки в Яндекс, Т-Банк, Сбер, Ozon, Т1, Контур, Авито, VK и Telegram-каналах.\n\nНажмите «Старт», чтобы открыть каталог или настроить уведомления.',
    }).catch(() => {});
    callTelegram('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: 'Открыть',
        web_app: { url: WEBAPP_URL },
      },
    }).catch(() => {});

    callTelegram('setMyCommands', {
      commands: [
        { command: 'start', description: 'Главное меню' },
        { command: 'vacancies', description: 'Стажировки и вакансии' },
        { command: 'companies', description: 'Компании' },
        { command: 'deadlines', description: 'Мои дедлайны и напоминания' },
        { command: 'notifications', description: 'Подписаться / настроить уведомления' },
        { command: 'help', description: 'Помощь' },
      ],
    }).catch(() => {});
  }

  // Initial channel sync on startup (delayed by 4s to let HTTP server start)
  setTimeout(() => {
    scanChannelsAndSyncSupabase(true).catch((e) => console.warn('[Startup Sync]', e.message));
  }, 4000);

  // Initial deadline reminders check (delayed by 12s) and recurring every 30 minutes
  setTimeout(() => {
    checkAndSendDeadlineReminders().catch((e) => console.warn('[Deadline Reminders]', e.message));
  }, 12000);

  setInterval(() => {
    checkAndSendDeadlineReminders().catch((e) => console.warn('[Deadline Reminders]', e.message));
  }, 30 * 60 * 1000);

  // Periodic channel tracking every 15 minutes (ensures active monitoring within Render lifecycle)
  setInterval(() => {
    scanChannelsAndSyncSupabase(true).catch((e) => console.warn('[Periodic Sync]', e.message));
  }, 15 * 60 * 1000);

  while (isRunning) {
    try {
      const res = await callTelegram('getUpdates', {
        offset,
        timeout: 25,
        allowed_updates: ['message', 'callback_query'],
      });

      if (res.ok && Array.isArray(res.result)) {
        for (const update of res.result) {
          offset = update.update_id + 1;
          if (update.message) {
            await handleMessage(update.message);
          } else if (update.callback_query) {
            await handleCallbackQuery(update.callback_query);
          }
        }
      } else if (!res.ok) {
        console.warn('Telegram API Error:', res.description);
        await new Promise((r) => setTimeout(r, 4000));
      }
    } catch (err) {
      console.warn('Сетевая ошибка при polling (переподключение через 3с):', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

// Clean signal handling for SIGTERM/SIGINT is registered above with graceful server shutdown

const isDirectRun =
  Boolean(process.argv[1]) &&
  !process.argv[1].includes('vk_bot') &&
  !process.argv[1].includes('sync') &&
  (path.basename(process.argv[1]) === 'bot.mjs' || path.basename(process.argv[1]) === 'bot.js');

if (isDirectRun && process.env.NODE_ENV !== 'test') {
  if (BOT_TOKEN) {
    pollUpdates();
  } else {
    // When running without Telegram token, still schedule background vacancy monitoring
    setTimeout(() => {
      scanChannelsAndSyncSupabase(true).catch((e) => console.warn('[Startup Sync]', e.message));
    }, 4000);
    setTimeout(() => {
      checkAndSendDeadlineReminders().catch((e) => console.warn('[Deadline Reminders]', e.message));
    }, 12000);
    setInterval(() => {
      scanChannelsAndSyncSupabase(true).catch((e) => console.warn('[Periodic Sync]', e.message));
    }, 15 * 60 * 1000);
    setInterval(() => {
      checkAndSendDeadlineReminders().catch((e) => console.warn('[Deadline Reminders]', e.message));
    }, 30 * 60 * 1000);
  }
}

// Start VK bot concurrently unless explicitly disabled via --no-vk
if (
  isDirectRun &&
  process.env.NODE_ENV !== 'test' &&
  !process.argv.includes('--no-vk')
) {
  import('./vk_bot.mjs')
    .then(({ startVkBot }) => {
      startVkBot().catch((err) => console.warn('[VK Bot Startup]', err.message));
    })
    .catch((err) => console.warn('[VK Bot Import]', err.message));
}
