import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { openTelegramLinkSmart } from '../lib/telegram';
import {
  formatSalary,
  isStrictVacancyPost,
  isVacancyActive,
  resolveApplyUrl,
  resolveChannelHandle,
  parseTelegramSource,
  resolveApplicationDeadlineIso,
  extractRecruitmentFromTags,
  getInternshipRecruitmentStatus,
  detectVacancyTrack,
  COMPANY_OFFICIAL_PORTALS,
  getDirectVacancyPortalUrl,
  isDirectVacancyUrl,
  getVacancySourceDetails,
} from '../lib/vacancyUrl';
import { SEED_INTERNSHIPS } from '../data/internships';
import { MONITORED_WEBSITES_LIST } from '../data/channels';
import { InternshipCard, cleanVacancyTitle, cleanVacancyTags } from '../components/InternshipCard';
import { ApplicationsView } from '../components/ApplicationsView';
import type { JobApplication, UserProgress } from '../types';

describe('Vacancy Quality & Link Integrity Verification', () => {
  describe('1. formatSalary', () => {
    it('returns standard "По договорённости" for empty / null / non-salary markers', () => {
      expect(formatSalary(null)).toBe('По договорённости');
      expect(formatSalary(undefined)).toBe('По договорённости');
      expect(formatSalary('')).toBe('По договорённости');
      expect(formatSalary('По договоренности')).toBe('По договорённости');
      expect(formatSalary('По договорённости')).toBe('По договорённости');
      expect(formatSalary('договорная')).toBe('По договорённости');
      expect(formatSalary('Оплачиваемая стажировка')).toBe('По договорённости');
      expect(formatSalary('оплачиваемая')).toBe('По договорённости');
      expect(formatSalary('не указана')).toBe('По договорённости');
    });

    it('formats salary object ranges cleanly', () => {
      expect(formatSalary({ from: 50000, to: 75000 })).toBe('от 50 000 до 75 000 ₽');
      expect(formatSalary({ from: 60000 })).toBe('от 60 000 ₽');
      expect(formatSalary({ to: 80000 })).toBe('до 80 000 ₽');
      expect(formatSalary({ amount: 70000 })).toBe('70 000 ₽');
    });

    it('formats raw string ranges with proper spaces and ₽ symbol', () => {
      expect(formatSalary('от 50 000 до 75 000 руб')).toBe('от 50 000 до 75 000 ₽');
      expect(formatSalary('60-80k')).toBe('от 60 000 до 80 000 ₽');
      expect(formatSalary('от 70 тыс руб')).toBe('от 70 000 ₽');
      expect(formatSalary('до 100 000 ₽')).toBe('до 100 000 ₽');
      expect(formatSalary('85000 ₽')).toBe('85 000 ₽');
    });

    it('preserves already clean ranges', () => {
      expect(formatSalary('от 65 000 до 85 000 ₽')).toBe('от 65 000 до 85 000 ₽');
    });
  });

  describe('2. isStrictVacancyPost', () => {
    it('accepts all 43 canonical SEED_INTERNSHIPS', () => {
      for (const item of SEED_INTERNSHIPS) {
        const isValid = isStrictVacancyPost(item.title, item.description);
        expect(isValid, `SEED item ${item.id} (${item.title}) should pass validator`).toBe(true);
      }
    });

    it('rejects marketing, courses, webinars and PR celebrations', () => {
      expect(isStrictVacancyPost('Стать аналитиком данных всего за 10 недель', 'Курс с гарантией трудоустройства')).toBe(false);
      expect(isStrictVacancyPost('Подкаст про IT карьеру', 'Слушайте новый выпуск')).toBe(false);
      expect(isStrictVacancyPost('Поздравляем с 8 марта!', 'Дарим мерч и подарки')).toBe(false);
      expect(isStrictVacancyPost('Опрос: какую IDE вы используете?', 'Голосуйте в канале')).toBe(false);
      // Real Telegram news / conference / event / outage posts
      expect(isStrictVacancyPost('По следам нашей поездки на DotNext ребята сами, без ИИ, сделали ролик...', 'За два дня конференции мы выступили с докладами')).toBe(false);
      expect(isStrictVacancyPost('Делаем в Новосибирске батл для backend-разработчиков 🎉', 'Kontur Verse — архитектурная игра')).toBe(false);
      expect(isStrictVacancyPost('В ближайшие дни доля доступных файлов будет увеличиваться . При это...', 'Инженеры Яндекса делают всё возможное')).toBe(false);
      expect(isStrictVacancyPost('Ищу 10 человек, которых научу собирать чат-ботов по шаблону', 'Стажер разработчик')).toBe(false);
      expect(isStrictVacancyPost('Стажер тестировщика в мастерскую / сервисный центр', 'Ремонт техники')).toBe(false);
      expect(isStrictVacancyPost('UX/UI-дизайнер Junior', 'Дизайн')).toBe(false);
    });

    it('rejects non-IT roles (sales, support, legal, accounting, logistics, HR, infosec)', () => {
      expect(isStrictVacancyPost('Младший специалист по продажам', 'B2B продажи')).toBe(false);
      expect(isStrictVacancyPost('Оператор call-центра', 'Прием входящих звонков')).toBe(false);
      expect(isStrictVacancyPost('Младший юрист', 'Договорная работа')).toBe(false);
      expect(isStrictVacancyPost('Помощник бухгалтера', 'Первичная документация')).toBe(false);
      expect(isStrictVacancyPost('Курьер на доставку', 'Доставка заказов')).toBe(false);
      expect(isStrictVacancyPost('Младший рекрутер в HR', 'Подбор персонала')).toBe(false);
      expect(isStrictVacancyPost('Младший специалист по фрод-мониторингу', 'Антифрод')).toBe(false);
      expect(isStrictVacancyPost('Младший риск-менеджер (недвижимость)', 'Оценка рисков')).toBe(false);
      expect(isStrictVacancyPost('Младший инженер КИПиА', 'Автоматика')).toBe(false);
      expect(isStrictVacancyPost('1С-программист стажер', 'Доработка конфигураций 1С')).toBe(false);
      expect(isStrictVacancyPost('Инженер по информационной безопасности', 'Защита данных')).toBe(false);
      expect(isStrictVacancyPost('Младший инженер по информационной безопасности', 'Безопасность')).toBe(false);
    });

    it('rejects senior/lead/middle roles without internship indicator', () => {
      expect(isStrictVacancyPost('Senior Python Developer', 'Разработка сервисов')).toBe(false);
      expect(isStrictVacancyPost('Старший разработчик React', 'Команда разработки')).toBe(false);
      expect(isStrictVacancyPost('Руководитель группы тестирования', 'Управление QA')).toBe(false);
      expect(isStrictVacancyPost('Middle Java Developer', 'Разработка бэкенда')).toBe(false);
      expect(isStrictVacancyPost('Мидл бэкенд разработчик', 'Сервисы')).toBe(false);
      expect(isStrictVacancyPost('Ведущий инженер по качеству', 'QA')).toBe(false);
      // General non-internship developer positions without junior/intern keywords
      expect(isStrictVacancyPost('Scala разработчик', 'Разработка на Scala')).toBe(false);
      expect(isStrictVacancyPost('Go-разработчик, Товародвижение и коммерция', 'Микросервисы')).toBe(false);
      expect(isStrictVacancyPost('Бэкенд разработчик Java | Python | Go | C++', 'Высокие нагрузки')).toBe(false);
      expect(isStrictVacancyPost('Разработчик на Java в команду B2B-платформы Яндекс 360', 'B2B')).toBe(false);
    });

    it('accepts legitimate junior / internship engineering roles across 6 directions', () => {
      expect(isStrictVacancyPost('Стажёр Frontend разработчик', 'React, TypeScript')).toBe(true);
      expect(isStrictVacancyPost('Junior Backend Engineer', 'Python, FastAPI, PostgreSQL')).toBe(true);
      expect(isStrictVacancyPost('Стажёр Flutter разработчик', 'Мобильная разработка')).toBe(true);
      expect(isStrictVacancyPost('Junior QA Automation', 'Автоматизация тестирования на Java')).toBe(true);
      expect(isStrictVacancyPost('Стажёр DevOps / SRE', 'Kubernetes, CI/CD, Docker')).toBe(true);
      expect(isStrictVacancyPost('Стажёр Data Scientist', 'ML, Python, PyTorch')).toBe(true);
      expect(isStrictVacancyPost('Стажёр Backend C# / .NET Developer (Directum RX)', 'Разработка ядра платформы')).toBe(true);
    });
  });

  describe('3. resolveApplyUrl & direct portals', () => {
    it('strips all search and direction query parameters', () => {
      expect(resolveApplyUrl('https://career.avito.com/vacancies/?search=android', 'Авито', undefined, 'mobile'))
        .not.toContain('?search=');
      expect(resolveApplyUrl('https://career.t1.ru/vacancies/?search=java', 'Холдинг Т1', undefined, 'backend'))
        .not.toContain('?search=');
      expect(resolveApplyUrl('https://education.tbank.ru/start/?direction=sre', 'Т-Банк', undefined, 'devops'))
        .not.toContain('?direction=');
      expect(resolveApplyUrl('https://kontur.ru/career/vacancies?search=react', 'Контур', undefined, 'frontend'))
        .not.toContain('?search=');
    });

    it('resolves relative job board and Avito vacancy URLs properly without triple slashes', () => {
      expect(resolveApplyUrl('/vacancy/138722040?query=sber', 'Сбер', undefined, 'backend'))
        .toBe('https://hh.ru/vacancy/138722040');
      expect(resolveApplyUrl('/vacancies/1000168452', 'Яндекс', undefined, 'backend'))
        .toBe('https://career.habr.com/vacancies/1000168452');
      expect(resolveApplyUrl('/vacancies/razrabotka/20812/', 'Авито', undefined, 'backend'))
        .toBe('https://start.avito.ru/tech');
    });

    it('resolves generic homepages to directional direct portals', () => {
      const avitoDirect = resolveApplyUrl('https://career.avito.com/', 'Авито', undefined, 'mobile');
      expect(avitoDirect).toBe('https://start.avito.ru/tech');

      const avitoDevops = resolveApplyUrl('https://career.avito.com', 'Авито', undefined, 'devops');
      expect(avitoDevops).toBe('https://start.avito.ru/tech');

      const avitoSearch = resolveApplyUrl('https://career.avito.com/vacancies/?search=стажер', 'Авито', undefined, 'frontend');
      expect(avitoSearch).toBe('https://start.avito.ru/tech');

      const tbankDirect = resolveApplyUrl('https://tbank.ru', 'Т-Банк', undefined, 'frontend');
      expect(tbankDirect).toBe('https://education.tbank.ru/start/frontend/');

      const konturDirect = resolveApplyUrl('https://kontur.ru', 'Контур', undefined, 'frontend');
      expect(konturDirect).toBe('https://kontur.ru/education/internship');

      const sberDirect = resolveApplyUrl('https://sbergraduate.ru', 'Сбер', undefined, 'data_science');
      expect(sberDirect).toBe('https://sbergraduate.ru/sberseasons-moscow/ml/');

      const directumDirect = resolveApplyUrl('https://career.directum.ru', 'Directum', undefined, 'frontend');
      expect(directumDirect).toBe('https://vk.com/student_directum');

      const directumLead = resolveApplyUrl('https://career.directum.ru/lead_product_ownerRX', 'Directum', undefined, 'backend');
      expect(directumLead).toBe('https://vk.com/student_directum');

      const directumVacancySlash = resolveApplyUrl('https://career.directum.ru/vacancy/', 'Directum', undefined, 'backend');
      expect(directumVacancySlash).toBe('https://vk.com/student_directum');

      const directumVacancyNoSlash = resolveApplyUrl('https://career.directum.ru/vacancy', 'Directum', undefined, 'qa');
      expect(directumVacancyNoSlash).toBe('https://vk.com/student_directum');
    });

    it('resolves official internship portals for target companies according to specifications', () => {
      // 1. Company official portals configuration
      expect(COMPANY_OFFICIAL_PORTALS.tbank).toBe('https://education.tbank.ru/start/');
      expect(COMPANY_OFFICIAL_PORTALS.kontur).toBe('https://kontur.ru/education/internship');
      expect(COMPANY_OFFICIAL_PORTALS.directum).toBe('https://vk.com/student_directum');
      expect(COMPANY_OFFICIAL_PORTALS.t1).toBe('https://career.t1.ru/vacancies/');
      expect(COMPANY_OFFICIAL_PORTALS.yandex).toBe('https://yandex.ru/yaintern/');
      expect(COMPANY_OFFICIAL_PORTALS.ozon).toBe('https://job.ozon.ru/it/camp/');
      expect(COMPANY_OFFICIAL_PORTALS.sber).toBe('https://sbergraduate.ru/sberseasons-moscow/');
      expect(COMPANY_OFFICIAL_PORTALS.avito).toBe('https://start.avito.ru/tech');
      expect(COMPANY_OFFICIAL_PORTALS.vk).toBe('https://internship.vk.company/vacancy');

      // 2. Avito specialized internship endpoints
      expect(getDirectVacancyPortalUrl('avito', 'mobile')).toBe('https://start.avito.ru/tech');
      expect(getDirectVacancyPortalUrl('avito', 'frontend')).toBe('https://start.avito.ru/tech');
      expect(getDirectVacancyPortalUrl('avito', 'backend')).toBe('https://start.avito.ru/tech');
      expect(getDirectVacancyPortalUrl('avito', 'devops')).toBe('https://start.avito.ru/tech');
      expect(getDirectVacancyPortalUrl('avito', 'qa')).toBe('https://start.avito.ru/tech');
      expect(getDirectVacancyPortalUrl('avito', 'data_science')).toBe('https://start.avito.ru/datascience-internship');
      expect(getDirectVacancyPortalUrl('avito', 'data_science', undefined, 'analytics')).toBe('https://start.avito.ru/analysts-internship');
      expect(getDirectVacancyPortalUrl('avito')).toBe('https://start.avito.ru/tech');

      // 3. Stale / senior Avito links are strictly intercepted
      expect(resolveApplyUrl('https://career.avito.com/vacancies/razrabotka/20803/', 'Авито', undefined, 'mobile'))
        .toBe('https://start.avito.ru/tech');
      expect(resolveApplyUrl('https://career.avito.com/vacancies/razrabotka/20812/', 'Авито', undefined, 'backend'))
        .toBe('https://start.avito.ru/tech');
      expect(resolveApplyUrl('https://career.avito.com/vacancies/analitika-dannykh/20816/', 'Авито', undefined, 'data_science', 'analytics'))
        .toBe('https://start.avito.ru/analysts-internship');
      expect(resolveApplyUrl('https://career.avito.com/vacancies/razrabotka/20803/', 'Авито'))
        .toBe('https://start.avito.ru/tech');

      // 4. Kontur student portal fallback
      expect(getDirectVacancyPortalUrl('kontur')).toBe('https://kontur.ru/education/internship');
      expect(resolveApplyUrl('https://kontur.ru/career/', 'Контур')).toBe('https://kontur.ru/education/internship');

      // 5. Directum portal fallback (verified student community)
      expect(getDirectVacancyPortalUrl('directum')).toBe('https://vk.com/student_directum');
      expect(resolveApplyUrl('https://career.directum.ru/vacancy/', 'Directum')).toBe('https://vk.com/student_directum');

      // 6. Yandex internship portal
      expect(getDirectVacancyPortalUrl('yandex')).toBe('https://yandex.ru/yaintern/');
      expect(resolveApplyUrl('https://yandex.ru/jobs/', 'Яндекс')).toBe('https://yandex.ru/yaintern/');

      // 7. Ozon Camp portal
      expect(getDirectVacancyPortalUrl('ozon')).toBe('https://job.ozon.ru/it/camp/');
      expect(resolveApplyUrl('https://job.ozon.ru/it/', 'Ozon')).toBe('https://job.ozon.ru/it/camp/');

      // 8. T1 live career vacancies portal
      expect(getDirectVacancyPortalUrl('t1')).toBe('https://career.t1.ru/vacancies/');
      expect(resolveApplyUrl('https://career.t1.ru/', 'Холдинг Т1')).toBe('https://career.t1.ru/vacancies/');
      expect(resolveApplyUrl('https://career.t1.ru/debut/open-school/', 'Холдинг Т1')).toBe('https://career.t1.ru/vacancies/');

      // 9. Sber Seasons portal
      expect(getDirectVacancyPortalUrl('sber')).toBe('https://sbergraduate.ru/sberseasons-moscow/');

      // 10. VK internship portal (vacancy catalog)
      expect(getDirectVacancyPortalUrl('vk')).toBe('https://internship.vk.company/vacancy');
      expect(resolveApplyUrl('https://internship.vk.company/', 'VK')).toBe('https://internship.vk.company/vacancy');

      // 11. Monitored websites list canonical URLs for all target employers
      const siteMap = Object.fromEntries(MONITORED_WEBSITES_LIST.map((w) => [w.id, w.url]));
      expect(siteMap['site-kontur']).toBe('https://kontur.ru/education/internship');
      expect(siteMap['site-tbank']).toBe('https://education.tbank.ru/start/');
      expect(siteMap['site-t1']).toBe('https://career.t1.ru/vacancies/');
      expect(siteMap['site-directum']).toBe('https://vk.com/student_directum');
      expect(siteMap['site-yandex']).toBe('https://yandex.ru/yaintern/');
      expect(siteMap['site-ozon']).toBe('https://job.ozon.ru/it/camp/');
      expect(siteMap['site-sber']).toBe('https://sbergraduate.ru/sberseasons-moscow/');
      expect(siteMap['site-avito']).toBe('https://start.avito.ru/tech');
    });

    it('preserves valid Telegram post URLs with post IDs', () => {
      const tgUrl = 'https://t.me/t1career/264';
      expect(resolveApplyUrl(tgUrl, 'Холдинг Т1', '@t1career', 'backend')).toBe(tgUrl);
    });

    it('preserves valid direct company vacancy URLs with ID or slug', () => {
      const directHabr = 'https://career.habr.com/vacancies/1000168452';
      expect(resolveApplyUrl(directHabr, 'Яндекс', undefined, 'backend')).toBe(directHabr);

      const directHh = 'https://hh.ru/vacancy/119567843';
      expect(resolveApplyUrl(directHh, 'СКБ Контур', undefined, 'qa')).toBe(directHh);

      // Regional HH subdomain normalized to canonical hh.ru
      expect(resolveApplyUrl('https://samara.hh.ru/vacancy/138980259?query=qa', 'Сбер', undefined, 'qa'))
        .toBe('https://hh.ru/vacancy/138980259');

      // Young&Junior direct Telegram job links stripped of UTM params cleanly
      expect(resolveApplyUrl('https://youngjunior.ru/python/jobs/128798?utm_source=telegram&utm_medium=junejob', 'МТС', '@young_june', 'backend'))
        .toBe('https://youngjunior.ru/python/jobs/128798');

      // Careerspace, GeekJob & Yandex Jobs direct vacancy URLs
      expect(resolveApplyUrl('https://careerspace.app/job/271910?utm_source=telegram', 'Company', '@careerspace'))
        .toBe('https://careerspace.app/job/271910');
      expect(resolveApplyUrl('https://yandex.ru/jobs/vacancies/yandex-research-ml-residency-1697', 'Яндекс', '@yandex_intern'))
        .toBe('https://yandex.ru/jobs/vacancies/yandex-research-ml-residency-1697');

      // Reject ad click trackers
      expect(resolveApplyUrl('https://adsrv.hh.ru/click?b=123', 'Сбер', undefined, 'backend'))
        .not.toContain('adsrv.hh.ru');
    });

    it('validates direct vacancy URLs vs generic stubs with isDirectVacancyUrl', () => {
      expect(isDirectVacancyUrl('https://hh.ru/vacancy/138980259')).toBe(true);
      expect(isDirectVacancyUrl('https://career.habr.com/vacancies/1000167264')).toBe(true);
      expect(isDirectVacancyUrl('https://youngjunior.ru/python/jobs/128798')).toBe(true);
      expect(isDirectVacancyUrl('https://yandex.ru/jobs/vacancies/ml-residency-1697')).toBe(true);
      expect(isDirectVacancyUrl('https://t.me/t1career/264')).toBe(true);

      expect(isDirectVacancyUrl('https://adsrv.hh.ru/click?b=123')).toBe(false);
      expect(isDirectVacancyUrl('https://kontur.ru/career/students')).toBe(false);
      expect(isDirectVacancyUrl('https://career.t1.ru/debut/open-school/')).toBe(false);
      expect(isDirectVacancyUrl('https://career.t1.ru/vacancies/')).toBe(false);
      expect(isDirectVacancyUrl('https://hh.ru/search/vacancy?text=python')).toBe(false);
    });

    it('labels sources accurately in getVacancySourceDetails and preserves aggregator TG handles', () => {
      expect(resolveChannelHandle('@young_june', 'ПАО Сбербанк')).toBe('@young_june');
      expect(resolveChannelHandle('@juno_jobs', 'Ozon Tech')).toBe('@juno_jobs');
      expect(resolveChannelHandle('@yuniorapp', 'МТС')).toBe('@yuniorapp');

      const yjSrc = getVacancySourceDetails('https://youngjunior.ru/data/jobs/128745', 'ПАО Сбербанк', '@young_june');
      expect(yjSrc.badgeLabel).toBe('TG @young_june');
      expect(yjSrc.applyUrl).toBe('https://youngjunior.ru/data/jobs/128745');

      const habrSrc = getVacancySourceDetails('https://career.habr.com/vacancies/1000167264', 'МТС Банк', 'career.habr.com');
      expect(habrSrc.badgeLabel).toBe('Хабр Карьера');
    });
  });

  describe('4. detectVacancyTrack', () => {
    it('detects Frontend tracks accurately', () => {
      expect(detectVacancyTrack('Стажёр Frontend React').directionId).toBe('frontend');
      expect(detectVacancyTrack('Junior Angular Developer').directionId).toBe('frontend');
      expect(detectVacancyTrack('Vue.js веб-разработчик').directionId).toBe('frontend');
    });

    it('detects Backend tracks accurately', () => {
      expect(detectVacancyTrack('Стажёр Python Backend').directionId).toBe('backend');
      expect(detectVacancyTrack('Junior Golang Developer').directionId).toBe('backend');
      expect(detectVacancyTrack('Java Spring Boot стажёр').directionId).toBe('backend');
    });

    it('detects Mobile tracks accurately', () => {
      expect(detectVacancyTrack('Junior Android Kotlin Developer').directionId).toBe('mobile');
      expect(detectVacancyTrack('Стажёр iOS Swift Developer').directionId).toBe('mobile');
      expect(detectVacancyTrack('Flutter Mobile Developer').directionId).toBe('mobile');
    });

    it('detects QA tracks accurately', () => {
      expect(detectVacancyTrack('Стажёр QA-инженер (ручное тестирование)').directionId).toBe('qa');
      expect(detectVacancyTrack('Junior QA Automation Python').directionId).toBe('qa');
    });

    it('detects DevOps tracks accurately', () => {
      expect(detectVacancyTrack('Стажёр SRE / DevOps').directionId).toBe('devops');
      expect(detectVacancyTrack('Junior Kubernetes Engineer').directionId).toBe('devops');
    });

    it('detects Data Science tracks accurately', () => {
      expect(detectVacancyTrack('Стажёр ML / Data Science').directionId).toBe('data_science');
      expect(detectVacancyTrack('Junior Аналитик данных').directionId).toBe('data_science');
    });
  });

  describe('5. resolveChannelHandle & target employer parity', () => {
    it('always maps target employers to their verified official channels regardless of raw input', () => {
      // 1. Sberbank
      expect(resolveChannelHandle('hh.ru/3529', 'Сбер')).toBe('@sber_careers');
      expect(resolveChannelHandle(undefined, 'Сбер (SberSeasons)')).toBe('@sber_careers');
      expect(resolveChannelHandle('sbergraduate.ru', 'Сбер AI')).toBe('@sber_careers');

      // 2. Avito
      expect(resolveChannelHandle('career.avito.com', 'Авито')).toBe('@avito_tech');
      expect(resolveChannelHandle(undefined, 'Avito Tech')).toBe('@avito_tech');
      expect(resolveChannelHandle('@avito_career', 'Авито')).toBe('@avito_tech');

      // 3. Ozon
      expect(resolveChannelHandle('hh.ru/2180', 'Ozon Tech')).toBe('@ozon_tech_career');
      expect(resolveChannelHandle('job.ozon.ru', 'Ozon')).toBe('@ozon_tech_career');
      expect(resolveChannelHandle(undefined, 'Ozon Tech')).toBe('@ozon_tech_career');

      // 4. VK
      expect(resolveChannelHandle('internship.vk.company', 'VK')).toBe('@vk_team');
      expect(resolveChannelHandle(undefined, 'VK (ВКонтакте)')).toBe('@vk_team');

      // 5. Т-Банк
      expect(resolveChannelHandle('education.tbank.ru', 'Т-Банк')).toBe('@tbank_team');
      expect(resolveChannelHandle('@tbank_start', 'Т-Банк (Тинькофф)')).toBe('@tbank_team');

      // 6. СКБ Контур
      expect(resolveChannelHandle('kontur.ru/career', 'СКБ Контур')).toBe('@KonturTech');
      expect(resolveChannelHandle('kontur_career', 'Контур')).toBe('@KonturTech');

      // 7. Directum
      expect(resolveChannelHandle('career.directum.ru', 'Directum')).toBe('@Life_in_Directum');
      expect(resolveChannelHandle(undefined, 'Directum')).toBe('@Life_in_Directum');

      // 8. Холдинг Т1
      expect(resolveChannelHandle('t1.ru/school', 'Холдинг Т1')).toBe('@t1career');
      expect(resolveChannelHandle(undefined, 'Холдинг Т1')).toBe('@t1career');

      // 9. Яндекс
      expect(resolveChannelHandle('yandex.ru/yabackend', 'Яндекс')).toBe('@yandex_intern');
      expect(resolveChannelHandle(undefined, 'Яндекс')).toBe('@yandex_intern');
    });

    it('handles external aggregator channels without mangling web domains', () => {
      expect(resolveChannelHandle('@normrabota', 'IT Channels')).toBe('@normrabota');
      expect(resolveChannelHandle('hh.ru/other', 'Неизвестная компания')).toBe('@IT_start_izh_bot');
      expect(resolveChannelHandle(undefined, '')).toBe('@IT_start_izh_bot');
    });
  });

  describe('6. isVacancyActive & freshness / relevance engine', () => {
    it('approves legitimate active 2026 internships with direct portals', () => {
      expect(
        isVacancyActive({
          title: 'Стажёр Frontend-разработчик (React)',
          company: 'Т-Банк (Тинькофф)',
          applyUrl: 'https://education.tbank.ru/start/frontend/',
          publishedAt: '2026-11-20T00:00:00.000Z',
          isActive: true,
        })
      ).toBe(true);

      expect(
        isVacancyActive({
          title: 'Стажёр Backend-разработчик (Python)',
          company: 'Яндекс',
          applyUrl: 'https://yandex.ru/yaintern/backend/',
          publishedAt: '2026-11-20T00:00:00.000Z',
          isActive: true,
        })
      ).toBe(true);

      expect(
        isVacancyActive({
          title: 'Стажёр Frontend-разработчик (Авито Старт)',
          company: 'Avito Tech',
          applyUrl: 'https://start.avito.ru/tech',
          publishedAt: '2026-11-20T00:00:00.000Z',
          isActive: true,
        })
      ).toBe(true);
    });

    it('rejects vacancies explicitly marked inactive, closed or archived', () => {
      expect(isVacancyActive({ title: 'Frontend intern', isActive: false })).toBe(false);
      expect(isVacancyActive({ title: 'Frontend intern', is_active: false })).toBe(false);
      expect(isVacancyActive({ title: 'Frontend intern', status: 'closed' })).toBe(false);
      expect(isVacancyActive({ title: 'Frontend intern', status: 'archived' })).toBe(false);
      expect(isVacancyActive({ title: 'Frontend intern', status: 'expired' })).toBe(false);
    });

    it('rejects expired vacancies by expiresAt date', () => {
      expect(
        isVacancyActive({
          title: 'Python Intern',
          expiresAt: '2020-01-01T00:00:00.000Z',
        })
      ).toBe(false);
    });

    it('rejects stale senior or archived Avito links (20803, 20812, 20816)', () => {
      expect(
        isVacancyActive({
          title: 'Стажёр Frontend',
          company: 'Авито',
          applyUrl: 'https://career.avito.com/vacancies/razrabotka/20803/',
        })
      ).toBe(false);

      expect(
        isVacancyActive({
          title: 'Стажёр Аналитик',
          company: 'Авито',
          applyUrl: 'https://career.avito.com/vacancies/analitika-dannykh/20816/',
        })
      ).toBe(false);
    });

    it('rejects inactive Directum frontend positions where target page has no internships', () => {
      expect(
        isVacancyActive({
          title: 'Стажёр Web-разработчик (TypeScript / React)',
          company: 'Directum',
          applyUrl: 'https://career.directum.ru/',
          isActive: false,
        })
      ).toBe(false);

      expect(
        isVacancyActive({
          title: 'Стажёр Web-разработчик (TypeScript / React)',
          company: 'Directum',
          applyUrl: 'https://career.directum.ru/vacancy/',
        })
      ).toBe(false);
    });

    it('rejects closed and archived HeadHunter positions', () => {
      expect(
        isVacancyActive({
          id: 'hh-3529-139656665',
          company: 'Сбер',
          title: 'Стажер QA',
          applyUrl: 'https://hh.ru/vacancy/139656665',
        })
      ).toBe(false);

      expect(
        isVacancyActive({
          id: 'hh-2180-138386223',
          company: 'Ozon Tech',
          title: 'Стажёр-разработчик Golang',
          applyUrl: 'https://hh.ru/vacancy/138386223',
        })
      ).toBe(false);
    });

    it('rejects closed aggregator postings exceeding 45-day TTL', () => {
      expect(
        isVacancyActive({
          id: 'hh-999-12345678',
          company: 'Some Company',
          title: 'Junior Go Developer',
          applyUrl: 'https://hh.ru/vacancy/12345678',
          publishedAt: '2026-01-01T00:00:00.000Z',
        })
      ).toBe(false);
    });

    it('rejects posts containing archive / closed notification phrases', () => {
      expect(
        isVacancyActive({
          title: 'Стажёр Frontend (набор закрыт)',
          description: 'Прием заявок окончен',
        })
      ).toBe(false);

      expect(
        isVacancyActive({
          title: 'Стажёр QA',
          description: 'Вакансия перенесена в архив',
        })
      ).toBe(false);
    });
  });

  describe('7. Fintech Programs, Telegram Group & Post Links, and Strict Deadlines', () => {
    it('supports T-Bank sre_engineer, Yandex yaintern tracks, T1 debut tracks, Kontur internship, and Ozon Tech', () => {
      expect(resolveApplyUrl('https://education.tbank.ru/start/sre_engineer/', 'Т-Банк', '@tbank_team', 'devops'))
        .toBe('https://education.tbank.ru/start/sre_engineer/');
      expect(isDirectVacancyUrl('https://education.tbank.ru/start/sre_engineer/')).toBe(true);
      expect(isDirectVacancyUrl('https://yandex.ru/yaintern/backend')).toBe(true);
      expect(isDirectVacancyUrl('https://career.t1.ru/debut/internship/java_developer')).toBe(true);
      expect(isDirectVacancyUrl('https://kontur.ru/education/internship#backend')).toBe(true);
      expect(isDirectVacancyUrl('https://ozon.tech/vacancies/0af69b46-af62-42cd-a46f-ffdb9f8ce8b6')).toBe(true);

      // Broken Kontur students & T1 open-school remain blocked
      expect(isDirectVacancyUrl('https://kontur.ru/career/students')).toBe(false);
      expect(isDirectVacancyUrl('https://career.t1.ru/debut/open-school/')).toBe(false);
    });

    it('parses "@channel/postId" into channel link + exact Telegram message link and renders both on InternshipCard', () => {
      const parsed = parseTelegramSource('@young_june/3706', 'МТС');
      expect(parsed.channelHandle).toBe('@young_june');
      expect(parsed.channelUrl).toBe('https://t.me/young_june');
      expect(parsed.postUrl).toBe('https://t.me/young_june/3706');
      expect(resolveChannelHandle('@young_june/3706', 'Сбер')).toBe('@young_june');

      const src = getVacancySourceDetails(
        'https://youngjunior.ru/python/jobs/128798',
        'МТС',
        '@young_june/3706',
        'backend',
        'python',
        'https://t.me/young_june/3706'
      );
      expect(src.officialChannelUrl).toBe('https://t.me/young_june');
      expect(src.postUrl).toBe('https://t.me/young_june/3706');

      const progress: UserProgress = { completedTopics: [], completedSubtopics: [], completedQuestions: [], repeatQuestions: [] };
      const html = renderToString(
        React.createElement(InternshipCard, {
          internship: {
            ...SEED_INTERNSHIPS[0],
            id: 'tg-test-1',
            company: 'МТС',
            sourceType: 'telegram',
            sourceChannel: '@young_june',
            sourcePostUrl: 'https://t.me/young_june/3706',
            applyUrl: 'https://youngjunior.ru/python/jobs/128798',
            recruitmentType: 'constant',
            applicationDeadline: 'Круглый год',
          },
          userProgress: progress,
          roadmapTopics: [],
          questions: [],
          onOpenPlan: () => {},
        })
      );

      expect(html).toContain('https://t.me/young_june');
      expect(html).toContain('https://t.me/young_june/3706');
      expect(html).toContain('В TG');
      expect(html).toContain('https://youngjunior.ru/python/jobs/128798');
    });

    it('distinguishes T-Bank Jan 31 deadline vs constant programs and omits deadline UI in ApplicationsView when absent', () => {
      const tbankScheduled = getInternshipRecruitmentStatus({
        company: 'Т-Банк',
        recruitmentType: 'scheduled',
        applicationDeadline: 'до 31 января',
      });
      expect(tbankScheduled.type).toBe('scheduled');
      expect(tbankScheduled.deadline).toBe('до 31 января');

      const tbankConstant = getInternshipRecruitmentStatus({
        company: 'Т-Банк',
        recruitmentType: 'constant',
        applicationDeadline: 'Круглый год',
      });
      expect(tbankConstant.type).toBe('constant');
      expect(tbankConstant.deadline).toBe('Круглый год');

      expect(resolveApplicationDeadlineIso({ recruitmentType: 'scheduled', applicationDeadline: 'до 31 января' })).toMatch(/^\d{4}-01-31T/);
      expect(resolveApplicationDeadlineIso({ recruitmentType: 'constant', applicationDeadline: 'Круглый год' })).toBe('');

      expect(extractRecruitmentFromTags(['Python', 'Набор до 31 января']).recruitmentType).toBe('scheduled');
      expect(extractRecruitmentFromTags(['Golang', 'Постоянный набор']).recruitmentType).toBe('constant');

      const appWithoutDeadline: JobApplication = {
        id: 'ya-no-deadline',
        vacancyId: 'ya-no-deadline',
        title: 'Стажёр Backend-разработчик',
        company: 'Яндекс',
        salary: 'от 75 000 до 100 000 ₽',
        location: 'Москва',
        format: 'Гибрид',
        applyUrl: 'https://yandex.ru/yaintern/backend',
        sourceType: 'portal',
        sourceChannel: '@yandex_intern',
        appliedAt: new Date().toISOString(),
        deadlineDate: '',
        deadlineAction: 'Подать заявку на сайте',
        status: 'applied',
      };

      const htmlNoDeadline = renderToString(
        React.createElement(ApplicationsView, {
          applications: [appWithoutDeadline],
          allInternships: SEED_INTERNSHIPS,
          onUpdateApplication: () => {},
          onRemoveApplication: () => {},
          onOpenPlan: () => {},
          onNavigateToCatalog: () => {},
        })
      );

      expect(htmlNoDeadline).not.toContain('Дедлайн по предоставлению');
      expect(htmlNoDeadline).not.toContain('Горящие дедлайны');
      expect(htmlNoDeadline).not.toContain('Сдать тестовое до ');
      expect(htmlNoDeadline).toContain('Пройти тестовое / отбор');
    });

    it('separates Fintech vs IT employers and routes Telegram vacancies directly to Telegram post CTA', async () => {
      const { getCompanySegment, getVacancySourceCategory } = await import('../lib/vacancyUrl');
      const { InternshipModal } = await import('../components/InternshipModal');

      expect(getCompanySegment('Т-Банк')).toBe('fintech');
      expect(getCompanySegment('Сбер')).toBe('fintech');
      expect(getCompanySegment('Альфа-Банк')).toBe('fintech');
      expect(getCompanySegment('Яндекс')).toBe('it');
      expect(getCompanySegment('Холдинг Т1')).toBe('it');
      expect(getCompanySegment('Контур')).toBe('it');

      expect(
        getVacancySourceCategory({
          sourceType: 'telegram',
          sourceChannel: '@young_june',
          applyUrl: 'https://youngjunior.ru/python/jobs/128798',
          sourcePostUrl: 'https://t.me/young_june/3706',
        })
      ).toBe('telegram');
      expect(
        getVacancySourceCategory({
          sourceType: 'api',
          applyUrl: 'https://hh.ru/vacancy/123456',
        })
      ).toBe('hh');
      expect(
        getVacancySourceCategory({
          sourceType: 'portal',
          applyUrl: 'https://career.habr.com/vacancies/999999',
        })
      ).toBe('habr');
      expect(
        getVacancySourceCategory({
          sourceType: 'portal',
          applyUrl: 'https://yandex.ru/yaintern/backend',
        })
      ).toBe('official');

      const tgVacancyWithSite = {
        id: 'tg-young-june-post-cta',
        company: 'Т-Банк',
        companyLogo: '💳',
        title: 'Junior Python разработчик (стажёр)',
        directionId: 'backend' as const,
        subTrackId: 'python' as const,
        format: 'Удаленно' as const,
        location: 'Москва',
        salary: 'от 80 000 ₽',
        tags: ['Python', 'FastAPI'],
        description: 'Тест перехода прямо к посту в Telegram',
        requirements: ['Python 3.11+'],
        responsibilities: ['Разработка backend-сервисов'],
        sourceType: 'telegram' as const,
        sourceChannel: '@young_june',
        sourcePostUrl: 'https://t.me/young_june/3706',
        applyUrl: 'https://youngjunior.ru/python/jobs/128798',
        publishedAt: new Date().toISOString(),
      };

      const progress: UserProgress = { completedTopics: [], completedSubtopics: [], completedQuestions: [], repeatQuestions: [] };

      const cardHtml = renderToString(
        React.createElement(InternshipCard, {
          internship: tgVacancyWithSite,
          userProgress: progress,
          roadmapTopics: [],
          questions: [],
          onOpenPlan: () => {},
        })
      );

      expect(cardHtml).toContain('В TG');
      expect(cardHtml).toContain('whitespace-nowrap');
      expect(cardHtml).toContain('h-[38px]');
      expect(cardHtml).toContain('href="https://t.me/young_june/3706"');
      expect(cardHtml).toContain('href="https://youngjunior.ru/python/jobs/128798"');

      const siteVacancyCardHtml = renderToString(
        React.createElement(InternshipCard, {
          internship: {
            ...tgVacancyWithSite,
            id: 'site-cta-parity',
            sourceType: 'portal' as const,
            sourceChannel: 'hh.ru',
            sourcePostUrl: undefined,
            applyUrl: 'https://hh.ru/vacancy/123456',
          },
          userProgress: progress,
          roadmapTopics: [],
          questions: [],
          onOpenPlan: () => {},
        })
      );
      expect(siteVacancyCardHtml).toContain('Отклик');
      expect(siteVacancyCardHtml).toContain('whitespace-nowrap');
      expect(siteVacancyCardHtml).toContain('h-[38px]');

      const modalHtml = renderToString(
        React.createElement(InternshipModal, {
          internship: tgVacancyWithSite,
          onClose: () => {},
          isFavorite: false,
          onToggleFavorite: () => {},
          roadmapTopics: [],
          questions: [],
          userProgress: progress,
          onToggleTopic: () => {},
          onToggleQuestion: () => {},
        })
      );

      expect(modalHtml).toContain('Открыть пост в TG');
      expect(modalHtml).toContain('href="https://t.me/young_june/3706"');
      expect(modalHtml).toContain('Сайт вакансии');
    });

    it('accepts official TG company internships (Alfa Future, Ozon Bank, AvitoTech) and rejects non-IT/event noise', () => {
      // Official IT internships from TG channels
      expect(
        isStrictVacancyPost(
          'Новый набор на Data Science Bootcamp',
          'Оплачиваемая программа Data Science Bootcamp для стажёров от Авито.'
        )
      ).toBe(true);
      expect(
        isStrictVacancyPost(
          'Стажёр-NLP в департамент по разработке моделей',
          'Оплачиваемая стажировка в Альфа-Банке: разработка NLP-моделей.'
        )
      ).toBe(true);
      expect(
        isStrictVacancyPost(
          'Стажёр в дирекцию развития ботов и виртуальных ассистентов',
          'Стажёр будет анализировать метрики и помогать команде ботов и виртуальных ассистентов.'
        )
      ).toBe(true);
      expect(
        isStrictVacancyPost(
          'Пишешь на JavaScript? Приходи на стажировку для разработчика интерфейсов',
          'Тебе предстоит разрабатывать интерфейсы на Vue.js и писать автотесты.'
        )
      ).toBe(true);

      // Non-IT office planning, school olympiads & conference digests rejected
      expect(
        isStrictVacancyPost(
          'Стажёр в управление инфраструктурных проектов',
          'Ты будешь разрабатывать планировки офисов банка и готовить рабочую архитектурную документацию.'
        )
      ).toBe(false);
      expect(
        isStrictVacancyPost(
          'Олимпиада по разработке PROD',
          'Открыта регистрация на олимпиаду для школьников 8–11 классов.'
        )
      ).toBe(false);
      expect(
        isStrictVacancyPost(
          'Google I/O 2026 Developer Keynote',
          'Что добавить в закладки android-разработчику: видео и доклады.'
        )
      ).toBe(false);
    });

    it('preserves exact channel handle and post URL for official TG channels in parseTelegramSource', () => {
      const alfa = parseTelegramSource('@alfafuture/3114', 'Альфа-Банк');
      expect(alfa.channelHandle).toBe('@alfafuture');
      expect(alfa.channelUrl).toBe('https://t.me/alfafuture');
      expect(alfa.postUrl).toBe('https://t.me/alfafuture/3114');

      const ozonCamp = parseTelegramSource('@ozoncamp/1742', 'Ozon Tech');
      expect(ozonCamp.channelHandle).toBe('@ozoncamp');
      expect(ozonCamp.channelUrl).toBe('https://t.me/ozoncamp');
      expect(ozonCamp.postUrl).toBe('https://t.me/ozoncamp/1742');

      const avitoTech = parseTelegramSource('@AvitoTech/3536', 'Avito Tech');
      expect(avitoTech.channelHandle).toBe('@AvitoTech');
      expect(avitoTech.channelUrl).toBe('https://t.me/AvitoTech');
      expect(avitoTech.postUrl).toBe('https://t.me/AvitoTech/3536');
    });

    it('renders exact message URL on Telegram chip, channel handle and CTA button in InternshipCard', () => {
      const vacancy = {
        id: 'tg-msg-all-links',
        company: 'Т-Банк',
        companyLogo: '💳',
        title: 'Стажёр Python Backend',
        directionId: 'backend' as const,
        subTrackId: 'python' as const,
        format: 'Удаленно' as const,
        location: 'Москва',
        salary: 'от 80 000 ₽',
        tags: ['Python', 'FastAPI'],
        description: 'Переход к сообщению в Telegram',
        requirements: ['Python'],
        responsibilities: ['Backend'],
        sourceType: 'telegram' as const,
        sourceChannel: '@young_june',
        sourcePostUrl: 'https://t.me/young_june/3706',
        applyUrl: 'https://youngjunior.ru/python/jobs/128798',
        publishedAt: new Date().toISOString(),
      };
      const progress: UserProgress = { completedTopics: [], completedSubtopics: [], completedQuestions: [], repeatQuestions: [] };

      const html = renderToString(
        React.createElement(InternshipCard, {
          internship: vacancy,
          userProgress: progress,
          roadmapTopics: [],
          questions: [],
          onOpenPlan: () => {},
        })
      );

      // Channel "@young_june" and "К посту в TG" button must both link straight to message 3706, without redundant "Telegram" chip/tag
      const postHrefMatches = html.match(/href="https:\/\/t\.me\/young_june\/3706"/g) || [];
      expect(postHrefMatches.length).toBeGreaterThanOrEqual(2);
      expect(html).not.toContain('href="https://t.me/young_june"');
      expect(html).not.toContain('>Telegram<');
    });

    it('cleans noisy department tails, conversational TG titles, Telegram tags and non-IT robotics roles', async () => {
      // @ts-ignore
      const { normalizeVacancyTitle } = await import('../../bot/bot.mjs');

      const cases: Array<[string, string]> = [
        ['Junior Frontend разработчик, Служба разработки электронного магазина', 'Junior Frontend разработчик'],
        ['Пишешь на JavaScript? Приходи на стажировку для разработчика интерфейсов', 'Стажёр Frontend-разработчик'],
        ['От стажёра до мидл DS-инженера за год', 'Стажёр Data Scientist'],
        ['Младший аналитик-разработчик Python, департамент казначейства', 'Младший аналитик-разработчик Python'],
        ['DWH Developer (офис Брянск)', 'DWH Developer'],
        ['Стажёр-NLP в департамент по разработке моделей', 'Стажёр NLP / ML-инженер'],
        ['Младший Аналитик данных [МТС Веб Сервисы]', 'Младший аналитик данных'],
      ];

      for (const [raw, expected] of cases) {
        expect(cleanVacancyTitle(raw)).toBe(expected);
        expect(normalizeVacancyTitle(raw)).toBe(expected);
      }

      const cleanedTags = cleanVacancyTags(['REACT', 'Telegram', 'Стажировка'], 'QazCloud');
      expect(cleanedTags).toContain('React');
      expect(cleanedTags).not.toContain('Telegram');

      expect(isStrictVacancyPost('Инженер по эксплуатации автономных роботов', '')).toBe(false);
    });

    it('openTelegramLinkSmart calls WebApp.openTelegramLink only inside Telegram Mini App and lets browsers use native href', () => {
      const openTelegramLinkMock = vi.fn();
      const preventDefaultInTg = vi.fn();
      const preventDefaultInBrowser = vi.fn();
      const prevWindow = (globalThis as any).window;

      try {
        // 1. Inside Telegram Mini App (initData is non-empty)
        (globalThis as any).window = {
          location: { search: '', hash: '' },
          Telegram: {
            WebApp: {
              initData: 'query_id=123&user=%7B%22id%22%3A1%7D',
              initDataUnsafe: { user: { id: 1, first_name: 'Test' } },
              openTelegramLink: openTelegramLinkMock,
            },
          },
        };
        openTelegramLinkSmart('https://t.me/alfafuture/3114', { preventDefault: preventDefaultInTg });
        expect(openTelegramLinkMock).toHaveBeenCalledWith('https://t.me/alfafuture/3114');
        expect(preventDefaultInTg).toHaveBeenCalledTimes(1);

        // 2. Outside Telegram Mini App (regular browser with empty initData)
        openTelegramLinkMock.mockClear();
        (globalThis as any).window = {
          location: { search: '', hash: '' },
          Telegram: {
            WebApp: {
              initData: '',
              initDataUnsafe: {},
              openTelegramLink: openTelegramLinkMock,
            },
          },
        };
        openTelegramLinkSmart('https://t.me/alfafuture/3114', { preventDefault: preventDefaultInBrowser });
        expect(openTelegramLinkMock).not.toHaveBeenCalled();
        expect(preventDefaultInBrowser).not.toHaveBeenCalled();
      } finally {
        (globalThis as any).window = prevWindow;
      }
    });

    it('handles Changellenge DS/NLP typos (Latin cтажер) and rejects non-IT designers', () => {
      expect(isStrictVacancyPost('Стажер-data scientist', 'Авито Москва удаленка')).toBe(true);
      expect(isStrictVacancyPost('Стажер ds-рисков', 'Сбер Москва')).toBe(true);
      expect(
        isStrictVacancyPost(
          'cтажер в отдел разработки и развития корпоративных карт и сервисов',
          'Альфа-Банк Москва'
        )
      ).toBe(true);
      expect(
        isStrictVacancyPost(
          'Коммуникационный дизайнер Junior / Junior+',
          'Создание постов, stories, reels в социальные сети и 3D-графики.'
        )
      ).toBe(false);
    });

    it('normalizes calendar deadline dates without UTC-to-local day shifts and allows manual deadline creation', async () => {
      const { parseCalendarDate, getCalendarDaysLeft } = await import('../lib/vacancyUrl');
      const { ApplicationsView } = await import('../components/ApplicationsView');
      const fixedNow = new Date('2026-12-09T12:00:00.000Z');

      const variants = [
        '2027-01-31T23:59:59.000Z',
        '2027-01-31T20:59:59.000Z',
        '2027-01-31T12:00:00.000Z',
        '2027-01-31',
      ];

      const daysResults = variants.map((raw) => getCalendarDaysLeft(raw, fixedNow));
      expect(new Set(daysResults).size).toBe(1);

      for (const raw of variants) {
        const parsed = parseCalendarDate(raw);
        expect(parsed).not.toBeNull();
        expect(parsed!.getFullYear()).toBe(2027);
        expect(parsed!.getMonth()).toBe(0);
        expect(parsed!.getDate()).toBe(31);
      }

      const appWithoutDeadline: JobApplication = {
        id: 'ya-manual-btn',
        vacancyId: 'ya-manual-btn',
        title: 'Стажёр Backend-разработчик',
        company: 'Яндекс',
        salary: 'от 80 000 ₽',
        location: 'Москва',
        format: 'Гибрид',
        applyUrl: 'https://yandex.ru/yaintern/backend',
        sourceType: 'portal',
        sourceChannel: '@yandex_intern',
        appliedAt: new Date().toISOString(),
        deadlineDate: '',
        deadlineAction: 'Подать заявку',
        status: 'applied',
      };

      const htmlNoDeadline = renderToString(
        React.createElement(ApplicationsView, {
          applications: [appWithoutDeadline],
          allInternships: SEED_INTERNSHIPS,
          onUpdateApplication: () => {},
          onRemoveApplication: () => {},
          onOpenPlan: () => {},
          onNavigateToCatalog: () => {},
        })
      );
      expect(htmlNoDeadline).toContain('Добавить дедлайн');
      expect(htmlNoDeadline).not.toContain('Дедлайн по предоставлению');

      const tbankApps: JobApplication[] = [
        {
          id: 'tbank-vue',
          vacancyId: 'tbank-vue',
          title: 'Junior Frontend-разработчик (Vue.js 3)',
          company: 'Т-Банк (Тинькофф)',
          salary: 'от 65 000 до 85 000 ₽',
          location: 'Москва',
          format: 'Удаленно',
          applyUrl: 'https://www.tbank.ru/career/it/frontend/',
          sourceType: 'portal',
          sourceChannel: '@tbank_career',
          appliedAt: fixedNow.toISOString(),
          deadlineDate: '2027-01-31T23:59:59.000Z',
          deadlineAction: 'Заполнить форму до 31 января включительно',
          status: 'applied',
        },
        {
          id: 'tbank-react',
          vacancyId: 'tbank-react',
          title: 'Стажёр Frontend-разработчик (React / Angular)',
          company: 'Т-Банк',
          salary: 'от 65 000 до 85 000 ₽',
          location: 'Москва / Санкт-Петербург',
          format: 'Удаленно',
          applyUrl: 'https://www.tbank.ru/career/it/react/',
          sourceType: 'portal',
          sourceChannel: '@tbank_career',
          appliedAt: fixedNow.toISOString(),
          deadlineDate: '2027-01-31T20:59:59.000Z',
          deadlineAction: 'Заполнить форму до 31 января включительно',
          status: 'applied',
        },
      ];

      const htmlTbank = renderToString(
        React.createElement(ApplicationsView, {
          applications: tbankApps,
          allInternships: SEED_INTERNSHIPS,
          onUpdateApplication: () => {},
          onRemoveApplication: () => {},
          onOpenPlan: () => {},
          onNavigateToCatalog: () => {},
        })
      );

      const matchesJan31 = htmlTbank.match(/31 января 2027/g) || [];
      expect(matchesJan31.length).toBeGreaterThanOrEqual(2);
      expect(htmlTbank).not.toContain('1 февраля 2027');
    });

    it('renders unified bot avatar icon-192.png in Navbar instead of legacy IT text badge', async () => {
      const { Navbar } = await import('../components/Navbar');
      const html = renderToString(
        React.createElement(Navbar, {
          activeTab: 'internships',
          setActiveTab: () => {},
          onOpenSubscribeModal: () => {},
        })
      );
      expect(html).toContain('icon-192.png');
      expect(html).not.toContain('>IT<');
    });
  });
});
