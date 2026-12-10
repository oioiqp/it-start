import React from 'react';
import {
  MapPin,
  Sparkles,
  ExternalLink,
  Send,
  GraduationCap,
  Globe,
  Home,
  Building2,
  CircleAlert,
  Star,
  Calendar,
  CheckCircle2,
  ListOrdered,
  Clock,
  X,
} from 'lucide-react';
import type { Internship, Question, RoadmapTopic, UserProgress } from '../types';
import { triggerHaptic, openTelegramLinkSmart } from '../lib/telegram';
import {
  formatSalary,
  getVacancySourceDetails,
  getInternshipRecruitmentStatus,
  parseCalendarDate,
} from '../lib/vacancyUrl';
import { getCompanyInfo } from '../data/companies';

interface InternshipCardProps {
  internship: Internship;
  userProgress: UserProgress;
  roadmapTopics: RoadmapTopic[];
  questions: Question[];
  onOpenPlan: (internship: Internship) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
  onOpenCompanyInfo?: (companyName: string) => void;
  isApplied?: boolean;
  appliedDeadline?: string;
  onApplyVacancy?: (internship: Internship) => void;
  onRemoveApplication?: (id: string) => void;
}

// Helper to clean repetitive noise, organizational tails and conversational promos from title
export function cleanVacancyTitle(title: string): string {
  if (!title) return '';

  let cleaned = String(title)
    .replace(/\bcтаж/gi, 'стаж')
    .replace(/\bbitrix\b/gi, 'Bitrix')
    .replace(/\s+/g, ' ')
    .trim();

  // Conversational & promo TG post titles -> clean role titles
  const lower = cleaned.toLowerCase();
  if (/пишешь на javascript.*разработчика интерфейсов/.test(lower) || /разработчика интерфейсов/.test(lower) && lower.includes('приходи')) {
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

  // General fallback for conversational/question TG titles
  if (/[?]/.test(cleaned) || /^(?:открываем|открыли|новый|приходи|ищем)\s+(?:набор|на стажировк)/i.test(lower)) {
    if (/(?:frontend|фронтенд|интерфейс|react|vue|angular|javascript)/i.test(lower)) return 'Стажёр Frontend-разработчик';
    if (/(?:data scien|ml|nlp|machine learning)/i.test(lower)) return 'Стажёр Data Scientist';
    if (/(?:аналитик|analyst)/i.test(lower)) return 'Стажёр-аналитик';
    if (/(?:qa|тестиров)/i.test(lower)) return 'Стажёр QA-инженер';
    if (/(?:devops|sre)/i.test(lower)) return 'Стажёр DevOps / SRE';
    if (/(?:android|ios|flutter|мобильн|mobile)/i.test(lower)) return 'Стажёр Mobile-разработчик';
    if (/(?:backend|бэкенд|python|java|golang|go\b|разработчик)/i.test(lower)) return 'Стажёр Backend-разработчик';
  }

  // 1. Remove trailing square brackets e.g. [МТС Веб Сервисы]
  cleaned = cleaned.replace(/\s*\[[^\]]+\]\s*$/g, '').trim();

  // 2. Remove comma/dash tails with departments, services, directions or company names
  cleaned = cleaned
    .replace(
      /(?:,\s*|\s+[—–-]\s+)(?:служба|департамент|отдел|управление|дирекция|команда|центр|направление|блок|офис|группа|сектор|лаборатория|трайб|кластер|подразделение|работа в it|ozon\s*bank|ozon\s*банк|ozon\s*tech|т-банк|яндекс|сбер|авито|мтс|vk|контур|directum)(?:\s+.*|$)/gi,
      ''
    )
    .trim();

  // 3. Remove "в департамент / отдел / офис / дирекцию ..." tails
  cleaned = cleaned
    .replace(/\s+в\s+(?:департамент|отдел|офис|дирекцию|управление|службу|команду|центр)(?:\s+.*|$)/gi, '')
    .trim();

  // 4. Remove trailing/company/department parentheses (noise, offices, programs, stacks)
  cleaned = cleaned
    .replace(
      /\s*\([^)]*(?:офис|команд|центр|департамент|служба|отдел|дирекц|трайб|кластер|подразделен|новосибирск|брянск|москва|спб|екатеринбург|контур|т-банк|тинькофф|ozon|т1|сбер|sber|avito|авито|vk|яндекс|yandex|directum|директум|стажировка т1)[^)]*\)/gi,
      ''
    )
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .trim();

  // 5. Normalize Стажер -> Стажёр and minor casing typos
  cleaned = cleaned
    .replace(/(^|\s)стажер(\s|$|-)/g, '$1стажёр$2')
    .replace(/(^|\s)Стажер(\s|$|-)/g, '$1Стажёр$2')
    .replace(/Младший Аналитик(?=\s|$)/g, 'Младший аналитик')
    .replace(/[,:;\-–—\s]+$/g, '')
    .trim();

  if (cleaned) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  return cleaned || title;
}

const TAG_DISPLAY_MAP: Record<string, string> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  python: 'Python',
  nodejs: 'Node.js',
  'node.js': 'Node.js',
  golang: 'Go',
  go: 'Go',
  java: 'Java',
  auto_qa: 'Auto QA',
  manual_qa: 'Manual QA',
  qa: 'QA',
  cicd_docker: 'Docker / CI/CD',
  k8s_iac: 'Kubernetes',
  analytics: 'Аналитика',
  ml_ai: 'ML / AI',
  ml: 'ML',
  data_science: 'Data Science',
  android: 'Android',
  ios: 'iOS',
  flutter: 'Flutter',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  sql: 'SQL',
  postgresql: 'PostgreSQL',
  docker: 'Docker',
};

// Helper to filter out duplicate tags that repeat company name, source names or noise
export function cleanVacancyTags(tags: string[], company: string, _title?: string): string[] {
  const companyLower = (company || '').toLowerCase();
  const excludeWords = [
    'контур.старт',
    'контур старт',
    'контур',
    'скб контур',
    'kontur',
    'т-банк',
    'тинькофф',
    'tbank',
    'т1',
    'директум',
    'directum',
    'directum rx',
    'директум rx',
    'ozon camp',
    'ozon tech',
    'ozon',
    'озон',
    'vk team',
    'vk',
    'вконтакте',
    'сбер',
    'sber',
    'sberseasons',
    'сберseasons',
    'авито',
    'avito',
    'авито старт',
    'avito tech',
    'открытая школа',
    'открытая школа т1',
    'т1 облако',
    'инфраструктура т1',
    'яндекс',
    'yandex',
    'яндекс интерны',
    'интерны',
    'стажировка',
    'старт',
    'финтех',
    'постоянный набор',
    'telegram',
    'телеграм',
    'тг',
    'tg',
    'hh.ru',
    'хабр карьера',
    'habr',
    'young&junior',
  ];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const tag of tags || []) {
    const rawTrimmed = String(tag || '').trim();
    const tagLower = rawTrimmed.toLowerCase();
    if (!tagLower) continue;

    // Skip if it matches company, known programs, source names, or internal deadline markers
    if (tagLower.startsWith('набор до ')) continue;
    if (excludeWords.some((w) => tagLower === w || tagLower.includes(w))) continue;
    if (companyLower && companyLower.includes(tagLower)) continue;

    const displayTag = TAG_DISPLAY_MAP[tagLower] || rawTrimmed;
    const displayKey = displayTag.toLowerCase();
    if (seen.has(displayKey)) continue;
    seen.add(displayKey);

    result.push(displayTag);
  }

  return result;
}

// Helper to clean location strings (removes street addresses and redundant format notes)
export function cleanLocation(loc: string): string {
  if (!loc) return '';
  let cleaned = loc.replace(/\s*\([^)]*\)/g, '').trim();
  cleaned = cleaned.replace(/\s*\/\s*(?:Удаленно|Гибрид|Офис)/gi, '').trim();
  return cleaned || loc;
}

// Helper to format published / deadline calendar date nicely without timezone shift
export function formatPublishedDate(dateStr: string): string {
  try {
    const d = parseCalendarDate(dateStr) || new Date(dateStr);
    if (isNaN(d.getTime())) return 'Недавно';
    const months = [
      'янв.', 'фев.', 'мар.', 'апр.', 'мая', 'июн.',
      'июл.', 'авг.', 'сен.', 'окт.', 'ноя.', 'дек.'
    ];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return 'Недавно';
  }
}

export const InternshipCard: React.FC<InternshipCardProps> = ({
  internship,
  userProgress,
  roadmapTopics,
  questions,
  onOpenPlan,
  isFavorite = false,
  onToggleFavorite,
  onOpenCompanyInfo,
  isApplied = false,
  appliedDeadline,
  onApplyVacancy,
  onRemoveApplication,
}) => {
  const [showSteps, setShowSteps] = React.useState(false);
  const [showApplyConfirm, setShowApplyConfirm] = React.useState(false);
  const companyInfo = getCompanyInfo(internship.company);
  const recruitmentInfo = getInternshipRecruitmentStatus(internship);
  const selectionSteps = companyInfo.selectionSteps && companyInfo.selectionSteps.length > 0
    ? companyInfo.selectionSteps
    : [
        'Подача онлайн-заявки и резюме',
        'Онлайн-тестирование по профильному стеку',
        'Тестовое задание с установленным дедлайном',
        'Техническое онлайн-собеседование',
        'Получение оффера и старт стажировки',
      ];

  // Compute readiness percentage
  const relevantTopics = roadmapTopics.filter(
    (t) =>
      t.directionId === internship.directionId &&
      (t.category === 'core' || t.subTrackId === internship.subTrackId)
  );

  const relevantQuestions = questions.filter(
    (q) =>
      q.directionId === internship.directionId &&
      (q.subTrackId === 'core' || q.subTrackId === internship.subTrackId)
  );

  const totalItems = relevantTopics.length + relevantQuestions.length;
  const completedCount =
    relevantTopics.filter((t) => userProgress.completedTopics.includes(t.id)).length +
    relevantQuestions.filter((q) => userProgress.completedQuestions.includes(q.id)).length;

  const readinessPercent = totalItems > 0 ? Math.round((completedCount / totalItems) * 100) : 0;

  const handleOpenPlan = () => {
    triggerHaptic('medium');
    onOpenPlan(internship);
  };

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('selection');
    onToggleFavorite?.(internship.id);
  };

  const handleOpenCompanyInfo = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('selection');
    onOpenCompanyInfo?.(internship.company);
  };

  const handleApplyClick = () => {
    triggerHaptic('medium');
    if (!isApplied) {
      setShowApplyConfirm(true);
    }
  };

  // Format badge rendering with clean, subtle, minimalist monochrome styling
  const renderFormatBadge = () => {
    let label = 'Гибрид';
    let icon = <Building2 className="w-3 h-3 opacity-60 shrink-0" />;

    if (internship.format === 'Удаленно') {
      label = 'Удалённо';
      icon = <Home className="w-3 h-3 opacity-60 shrink-0" />;
    } else if (internship.format === 'Офис') {
      label = 'В офисе';
      icon = <Building2 className="w-3 h-3 opacity-60 shrink-0" />;
    }

    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300 whitespace-nowrap shrink-0"
        title={`Формат: ${internship.format}`}
      >
        {icon}
        <span>{label}</span>
      </span>
    );
  };

  // Concise, subtle recruitment chip (no glowing neon colors)
  const renderRecruitmentChip = () => {
    let label = 'Постоянно';
    let note = recruitmentInfo.note || 'Постоянный набор';

    if (recruitmentInfo.type === 'scheduled') {
      if (recruitmentInfo.deadline === 'Набор закрыт') {
        label = 'Закрыт';
      } else if (recruitmentInfo.deadline.startsWith('до ')) {
        label = recruitmentInfo.deadline;
      } else {
        label = `до ${recruitmentInfo.deadline}`;
      }
      note = recruitmentInfo.note || `Приём заявок ${recruitmentInfo.deadline}`;
    }

    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300 whitespace-nowrap shrink-0"
        title={note}
      >
        <Clock className="w-3 h-3 opacity-60 shrink-0" />
        <span>{label}</span>
      </span>
    );
  };

  const cleanedTitle = cleanVacancyTitle(internship.title);
  const cleanedTags = cleanVacancyTags(internship.tags, internship.company, cleanedTitle);
  const locText = cleanLocation(internship.location);
  const isRemoteOnlyLoc = /^(удаленно|удалённо|remote)$/i.test(locText);
  const publishedDateText = formatPublishedDate(internship.publishedAt);
  const src = getVacancySourceDetails(
    internship.applyUrl,
    internship.company,
    internship.sourceChannel,
    internship.directionId,
    internship.subTrackId,
    internship.sourcePostUrl
  );
  const isTelegramOrigin = src.type === 'telegram_post' || internship.sourceType === 'telegram';
  const exactPostUrl =
    src.postUrl ||
    (/^https?:\/\/t\.me\/[a-zA-Z0-9_]+\/\d+/i.test(src.applyUrl) ? src.applyUrl : undefined);
  const primaryApplyHref = isTelegramOrigin && exactPostUrl ? exactPostUrl : src.applyUrl;
  const secondarySiteHref =
    isTelegramOrigin && exactPostUrl && src.applyUrl && src.applyUrl !== exactPostUrl
      ? src.applyUrl
      : undefined;

  return (
    <div className="group relative rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col justify-between liquid-glass liquid-glass-interactive overflow-hidden">
      {/* Top row */}
      <div>
        {/* Row 1: Company + Star + Salary Pill */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-3 mb-2">
          <div className="inline-flex items-center gap-1.5 max-w-full min-w-0 flex-1">
            <span className="font-bold text-sm text-neutral-950 dark:text-white font-sans tracking-tight truncate min-w-0">
              {internship.company}
            </span>

            {/* Information icon: circle with exclamation mark as specified in requirements */}
            <button
              type="button"
              onClick={handleOpenCompanyInfo}
              className="p-0.5 rounded-full text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title={`Информация о компании ${internship.company}`}
              aria-label={`О компании ${internship.company}`}
            >
              <CircleAlert className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Right Header Capsule: Favorite Star & Clean Salary Pill */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleFavorite}
              className={`p-1.5 rounded-full transition-all duration-150 active:scale-90 cursor-pointer ${
                isFavorite
                  ? 'bg-amber-400/15 text-amber-500'
                  : 'text-neutral-400 hover:text-amber-400 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              title={isFavorite ? 'В избранном (нажмите, чтобы убрать)' : 'Добавить в избранное'}
              aria-label="В избранное"
            >
              <Star
                className={`w-4 h-4 transition-colors ${
                  isFavorite ? 'fill-amber-400 text-amber-500' : ''
                }`}
              />
            </button>

            <div className="text-right shrink-0">
              <span className="px-2.5 sm:px-3 py-1 rounded-full text-xs sm:text-sm font-bold block liquid-glass-pill text-neutral-900 dark:text-white tracking-tight">
                {formatSalary(internship.salary)}
              </span>
            </div>
          </div>
        </div>

        {/* Row 2: Full-width uniform metadata strip (same layout across all cards) */}
        <div className="min-h-[24px] flex items-center gap-1.5 flex-wrap mb-3 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
          {!isRemoteOnlyLoc && locText && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300 shrink-0">
              <MapPin className="w-3 h-3 opacity-60 shrink-0" />
              <span className="truncate max-w-[115px] sm:max-w-[135px]">{locText}</span>
            </span>
          )}
          {renderFormatBadge()}
          {renderRecruitmentChip()}
        </div>

        {/* Position Title (clean and concise with standardized line-clamp) */}
        <h3 className="text-sm sm:text-base font-bold transition-colors tracking-tight line-clamp-2 min-h-[2.5rem] sm:min-h-[2.75rem] mb-2 leading-snug text-neutral-950 group-hover:text-black dark:text-white dark:group-hover:text-neutral-100 font-sans">
          {cleanedTitle}
        </h3>

        {/* Clean Tech Stack Tags (filtered against company name, noise & Telegram repeats) */}
        <div className="min-h-[28px] flex flex-wrap items-center gap-1.5 mb-3">
          {cleanedTags.slice(0, 4).map((tag, idx) => (
            <span
              key={idx}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors liquid-glass-pill text-neutral-700 dark:text-neutral-300 hover:bg-white/50 cursor-default"
            >
              {tag}
            </span>
          ))}
          {cleanedTags.length > 4 && (
            <span className="px-2 py-1 rounded-full text-[10px] font-medium liquid-glass-pill text-neutral-500 dark:text-neutral-400">
              +{cleanedTags.length - 4}
            </span>
          )}
        </div>

        {/* Selection Steps Toggle (Что нужно сделать для того, чтобы пройти на стажировку) */}
        <div className="mb-3.5">
          <button
            type="button"
            onClick={() => setShowSteps(!showSteps)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5 text-neutral-500" />
            <span>{showSteps ? 'Скрыть этапы отбора' : 'Как пройти на стажировку (этапы)'}</span>
          </button>

          {showSteps && (
            <div className="mt-2 p-2.5 rounded-xl liquid-glass-subtle space-y-1 text-[11px] text-neutral-700 dark:text-neutral-300 animate-fade-in">
              <div className="flex items-center gap-1.5 font-semibold text-neutral-900 dark:text-white mb-1">
                <Clock className="w-3 h-3 text-neutral-500 dark:text-neutral-400" />
                <span>Этапы отбора в {companyInfo.shortName || internship.company}:</span>
              </div>
              <ol className="list-decimal list-inside space-y-0.5 pl-0.5">
                {selectionSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>

      {/* Bottom section: Readiness bar & Buttons */}
      <div className="pt-3 border-t border-black/5 dark:border-white/5 space-y-3">
        {/* Readiness Bar */}
        <div className="rounded-2xl p-3 liquid-glass-subtle">
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400 font-medium">
              <Sparkles className="w-3 h-3 text-neutral-400 dark:text-neutral-500" />
              Готовность к стеку:
            </span>
            <span className="font-bold text-neutral-900 dark:text-white">{readinessPercent}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full overflow-hidden bg-black/5 dark:bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-500 bg-neutral-800 dark:bg-neutral-200"
              style={{ width: `${readinessPercent}%` }}
            />
          </div>
        </div>

        {/* Source and Actions (fixed-height action bar: zero layout shift on apply click) */}
        <div className="space-y-2.5">
          <div className="min-h-[22px] flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              {isTelegramOrigin ? (
                <div className="flex items-center gap-1.5 min-w-0 flex-nowrap overflow-hidden">
                  <a
                    href={exactPostUrl || src.officialChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.stopPropagation();
                      openTelegramLinkSmart(exactPostUrl || src.officialChannelUrl, e);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white transition-colors truncate min-w-0"
                    title={
                      exactPostUrl
                        ? `Перейти к сообщению в канале ${src.officialChannelHandle}: ${exactPostUrl}`
                        : `Перейти в канал: ${src.officialChannelHandle}`
                    }
                  >
                    <Send className="w-3 h-3 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="truncate underline decoration-neutral-300 dark:decoration-neutral-700">
                      {src.officialChannelHandle}
                    </span>
                  </a>
                  {secondarySiteHref && (
                    <a
                      href={secondarySiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 hover:text-black dark:bg-white/10 dark:text-neutral-300 transition-colors whitespace-nowrap shrink-0"
                      title={`Открыть страницу отклика на сайте: ${secondarySiteHref}`}
                    >
                      <span>Сайт</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                    </a>
                  )}
                </div>
              ) : (
                <a
                  href={src.badgeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold truncate max-w-full text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white transition-colors"
                  title={src.badgeTooltip}
                >
                  <Globe className="w-3.5 h-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
                  <span className="truncate underline decoration-neutral-300 dark:decoration-neutral-700">
                    {src.badgeLabel}
                  </span>
                </a>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
              <Calendar className="w-3 h-3 opacity-60 shrink-0" />
              <span>{publishedDateText}</span>
            </span>
          </div>

          <div className="min-h-[38px] flex items-center justify-end">
            {showApplyConfirm && !isApplied ? (
              <div className="w-full h-[38px] px-3 rounded-full liquid-glass-subtle border border-black/5 dark:border-white/10 flex items-center justify-between gap-2 text-xs animate-fade-in">
                <span className="text-neutral-700 dark:text-neutral-300 font-medium truncate">
                  Добавить в отклики?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('success');
                      onApplyVacancy?.(internship);
                      setShowApplyConfirm(false);
                    }}
                    className="px-3 py-1 rounded-full text-[11px] font-semibold bg-neutral-900 hover:bg-black text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 transition-all active:scale-95 cursor-pointer shadow-xs"
                  >
                    Да
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowApplyConfirm(false);
                    }}
                    className="p-1 rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    title="Закрыть"
                    aria-label="Закрыть"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full flex items-center justify-between gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Minimalist Tracker Toggle */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerHaptic('selection');
                      if (isApplied) {
                        onRemoveApplication?.(internship.id);
                      } else {
                        onApplyVacancy?.(internship);
                      }
                    }}
                    className={`flex items-center gap-1.5 px-3 h-[38px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer ${
                      isApplied
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
                        : 'liquid-glass-pill hover:bg-white/50 text-neutral-700 dark:text-neutral-300'
                    }`}
                    title={
                      isApplied
                        ? `Отклик в трекере${appliedDeadline ? ` (${appliedDeadline})` : ''} — нажмите, чтобы убрать`
                        : 'Отметить отклик в трекере откликов'
                    }
                  >
                    <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isApplied ? 'text-white dark:text-neutral-950' : 'text-neutral-400'}`} />
                    <span className="hidden sm:inline">{isApplied ? 'В откликах' : 'Откликнулся'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenPlan}
                    className="flex items-center gap-1.5 px-3.5 sm:px-4 h-[38px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-95 liquid-glass-pill hover:bg-white/50 text-neutral-800 dark:text-neutral-200 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5 shrink-0 text-neutral-600 dark:text-neutral-400" />
                    <span>План</span>
                  </button>
                </div>

                <a
                  href={primaryApplyHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    handleApplyClick();
                    if (primaryApplyHref.includes('t.me/')) {
                      openTelegramLinkSmart(primaryApplyHref, e);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 h-[38px] min-w-[92px] sm:min-w-[98px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-95 bg-neutral-900 hover:bg-black text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-900 shadow-xs cursor-pointer"
                  title={isTelegramOrigin && exactPostUrl ? `Перейти к посту в Telegram: ${exactPostUrl}` : src.actionLabel}
                >
                  <span>{isTelegramOrigin && exactPostUrl ? 'В TG' : 'Отклик'}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
