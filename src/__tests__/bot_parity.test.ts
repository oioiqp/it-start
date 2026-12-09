import { describe, it, expect, beforeEach } from 'vitest';

describe('Bot Parity & Comprehensive Functionality Tests (Telegram & VKontakte)', { timeout: 25000 }, () => {
  let tgBot: any;
  let vkBot: any;

  beforeEach(async () => {
    // @ts-ignore
    tgBot = await import('../../bot/bot.mjs');
    // @ts-ignore
    vkBot = await import('../../bot/vk_bot.mjs');
  });

  describe('1. Shared Data & Configuration Parity', () => {
    it('both bots share all 9 target employers', () => {
      expect(tgBot.COMPANIES_DATA).toBeDefined();
      expect(tgBot.COMPANIES_DATA.length).toBe(9);

      const expectedIds = ['t1', 'kontur', 'tbank', 'directum', 'yandex', 'ozon', 'sber', 'avito', 'vk'];
      expectedIds.forEach((id) => {
        const comp = tgBot.findCompanyByQuery(id);
        expect(comp).toBeDefined();
        expect(comp?.id).toBe(id);
      });
    });

    it('both bots share all 6 directions with aliases', () => {
      expect(tgBot.DIRECTION_ALIASES).toBeDefined();
      expect(vkBot.VK_DIRECTION_ALIASES).toBeDefined();

      const expectedDirs = ['frontend', 'backend', 'mobile', 'data_science', 'qa', 'devops'];
      expectedDirs.forEach((dir) => {
        expect(tgBot.DIRECTION_ALIASES[dir]).toBeDefined();
        expect(tgBot.DIRECTION_TITLES[dir]).toBeDefined();
        expect(tgBot.resolveDirectionByQuery(dir)).toBe(dir);
        expect(vkBot.resolveDirectionByQuery(dir)).toBe(dir);
      });

      // Russian synonyms
      expect(tgBot.resolveDirectionByQuery('фронтенд')).toBe('frontend');
      expect(tgBot.resolveDirectionByQuery('бэкенд')).toBe('backend');
      expect(tgBot.resolveDirectionByQuery('мобилка')).toBe('mobile');
      expect(tgBot.resolveDirectionByQuery('дата сайнс')).toBe('data_science');
      expect(tgBot.resolveDirectionByQuery('тестирование')).toBe('qa');
      expect(tgBot.resolveDirectionByQuery('девопс')).toBe('devops');

      expect(vkBot.resolveDirectionByQuery('фронтенд')).toBe('frontend');
      expect(vkBot.resolveDirectionByQuery('бэкенд')).toBe('backend');
    });

    it('both bots export status diagnostics', () => {
      const tgStatus = tgBot.getTgBotStatus();
      expect(tgStatus.bot).toBe('IT-Старт Telegram Бот');
      expect(tgStatus.commandsCount).toBe(12);
      expect(tgStatus.channelsCount).toBeGreaterThan(0);
      expect(tgStatus.websitesCount).toBeGreaterThan(0);
      expect(tgStatus.subscribersCount).toBeDefined();

      const vkStatus = vkBot.getVkBotStatus();
      expect(vkStatus.bot).toBe('IT-Старт VK Бот');
      expect(vkStatus.commandsCount).toBe(12);
      expect(vkStatus.channelsCount).toBeGreaterThan(0);
      expect(vkStatus.websitesCount).toBeGreaterThan(0);
      expect(vkStatus.companiesCount).toBe(9);
      expect(vkStatus.subscribersCount).toBeDefined();
      expect(vkStatus.version).toBe('5.199');
    });
  });

  describe('2. Telegram Bot Command Suite & Fallback', () => {
    const mockChatId = 778899;

    it('handles /start and Russian greetings', async () => {
      const resStart = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/start',
        from: { first_name: 'Алексей', username: 'alex_tg' },
      });
      expect(resStart.ok).toBe(true);
      expect(resStart.type).toBe('start');
      expect(resStart.replyText).toContain('Алексей');
      expect(resStart.replyText).toContain(String(mockChatId));

      const resHello = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: 'Привет!',
        from: { first_name: 'Алексей', username: 'alex_tg' },
      });
      expect(resHello.ok).toBe(true);
      expect(resHello.type).toBe('start');
    });

    it('handles /vacancies and direction filters', async () => {
      // All vacancies
      const resAll = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/vacancies',
      });
      expect(resAll.ok).toBe(true);
      expect(resAll.type).toBe('vacancies');
      expect(resAll.filter).toBe('all');
      expect(resAll.count).toBeGreaterThan(0);

      // Direction argument: frontend
      const resFront = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/vacancies frontend',
      });
      expect(resFront.ok).toBe(true);
      expect(resFront.type).toBe('vacancies');
      expect(resFront.filter).toBe('frontend');

      // Russian direction text directly: «бэкенд»
      const resBack = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: 'бэкенд',
      });
      expect(resBack.ok).toBe(true);
      expect(resBack.type).toBe('vacancies');
      expect(resBack.filter).toBe('backend');

      // Company argument: /vacancies t1
      const resComp = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/vacancies t1',
      });
      expect(resComp.ok).toBe(true);
      expect(resComp.type).toBe('company_details');
      expect(resComp.companyId).toBe('t1');
    });

    it('handles /companies and specific company lookups', async () => {
      const resCompList = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/companies',
      });
      expect(resCompList.ok).toBe(true);
      expect(resCompList.type).toBe('companies');
      expect(resCompList.count).toBe(9);

      // Direct company command
      const resDirectum = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/company_directum',
      });
      expect(resDirectum.ok).toBe(true);
      expect(resDirectum.type).toBe('company_details');
      expect(resDirectum.companyId).toBe('directum');

      // Direct word
      const resKontur = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: 'контур',
      });
      expect(resKontur.ok).toBe(true);
      expect(resKontur.type).toBe('company_details');
      expect(resKontur.companyId).toBe('kontur');
    });

    it('handles /roadmaps, /questions, /site, /status, /vk, /help', async () => {
      const resRoadmaps = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/roadmaps' });
      expect(resRoadmaps.ok).toBe(true);
      expect(resRoadmaps.type).toBe('roadmaps');

      const resQuestions = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/questions' });
      expect(resQuestions.ok).toBe(true);
      expect(resQuestions.type).toBe('questions');

      const resSite = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/site' });
      expect(resSite.ok).toBe(true);
      expect(resSite.type).toBe('site');

      const resStatus = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/status' });
      expect(resStatus.ok).toBe(true);
      expect(resStatus.type).toBe('status');

      const resVk = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/vk' });
      expect(resVk.ok).toBe(true);
      expect(resVk.type).toBe('vk');

      const resHelp = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/help' });
      expect(resHelp.ok).toBe(true);
      expect(resHelp.type).toBe('help');
    });

    it('handles /id, /subscribe, and /unsubscribe', async () => {
      const resId = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/id',
        from: { username: 'alex_tg', first_name: 'Алексей' },
      });
      expect(resId.ok).toBe(true);
      expect(resId.type).toBe('id');

      const resSub = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/subscribe',
        from: { username: 'alex_tg', first_name: 'Алексей' },
      });
      expect(resSub.ok).toBe(true);
      expect(resSub.type).toBe('subscribe');

      const resUnsub = await tgBot.handleMessage({
        chat: { id: mockChatId },
        text: '/unsubscribe',
      });
      expect(resUnsub.ok).toBe(true);
      expect(resUnsub.type).toBe('unsubscribe');
    });

    it('handles manual scan command /scan and reports parsed statistics', async () => {
      const resScan = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '/scan' });
      expect(resScan.ok).toBe(true);
      expect(resScan.type).toBe('scan');
      expect(resScan.result).toBeDefined();
      expect(resScan.result.channelsChecked).toBeGreaterThan(0);
      expect(resScan.result.websitesChecked).toBeGreaterThan(0);
    }, 25000);

    it('handles numeric menu shortcuts and prevents single letters from false company matches', async () => {
      // Numeric shortcuts
      const resNum1 = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '1' });
      expect(resNum1.ok).toBe(true);
      expect(resNum1.type).toBe('vacancies');

      const resNum2 = await tgBot.handleMessage({ chat: { id: mockChatId }, text: '2' });
      expect(resNum2.ok).toBe(true);
      expect(resNum2.type).toBe('companies');

      // 'веб' must open site, not frontend vacancies
      const resWeb = await tgBot.handleMessage({ chat: { id: mockChatId }, text: 'веб' });
      expect(resWeb.ok).toBe(true);
      expect(resWeb.type).toBe('site');

      // Single characters must NOT match company T1 or any company
      const resLetterT = await tgBot.handleMessage({ chat: { id: mockChatId }, text: 'т' });
      expect(resLetterT.type).toBe('unknown');

      const resLetterYa = await tgBot.handleMessage({ chat: { id: mockChatId }, text: 'я' });
      expect(resLetterYa.type).toBe('unknown');

      const resLetterA = await tgBot.handleMessage({ chat: { id: mockChatId }, text: 'а' });
      expect(resLetterA.type).toBe('unknown');
    });

    it('handles unknown command fallback gracefully', async () => {
      const resUnknown = await tgBot.handleMessage({ chat: { id: mockChatId }, text: 'непонятный_текст_12345' });
      expect(resUnknown.ok).toBe(true);
      expect(resUnknown.type).toBe('unknown');
    });

    it('handles callback queries for inline buttons', async () => {
      const cbVac = await tgBot.handleCallbackQuery({
        id: 'cb_1',
        message: { chat: { id: mockChatId } },
        data: 'vacancies:all',
      });
      expect(cbVac.ok).toBe(true);
      expect(cbVac.type).toBe('vacancies');

      const cbDir = await tgBot.handleCallbackQuery({
        id: 'cb_2',
        message: { chat: { id: mockChatId } },
        data: 'direction:frontend',
      });
      expect(cbDir.ok).toBe(true);
      expect(cbDir.type).toBe('vacancies');
      expect(cbDir.filter).toBe('frontend');

      const cbComp = await tgBot.handleCallbackQuery({
        id: 'cb_3',
        message: { chat: { id: mockChatId } },
        data: 'company:yandex',
      });
      expect(cbComp.ok).toBe(true);
      expect(cbComp.type).toBe('company_details');

      const cbRoadmaps = await tgBot.handleCallbackQuery({
        id: 'cb_4',
        message: { chat: { id: mockChatId } },
        data: 'roadmaps',
      });
      expect(cbRoadmaps.ok).toBe(true);
      expect(cbRoadmaps.type).toBe('roadmaps');
    });
  });

  describe('3. VK Bot Command Suite & Parity', () => {
    const mockPeerId = 889900;

    it('handles /id command in VK', async () => {
      const resId = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/id' });
      expect(resId.ok).toBe(true);
      expect(resId.type).toBe('id');
      expect(resId.peerId).toBe(mockPeerId);
      expect(resId.reply.message).toContain(String(mockPeerId));
      expect(resId.reply.message).toContain('Peer ID');
    });

    it('handles /scan and /sync commands in VK with real scan report', async () => {
      const resScan = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/scan' });
      expect(resScan.ok).toBe(true);
      expect(resScan.type).toBe('scan');
      expect(resScan.result).toBeDefined();
      expect(resScan.result.channelsChecked).toBeGreaterThan(0);
      expect(resScan.result.websitesChecked).toBeGreaterThan(0);
      expect(resScan.reply.message).toContain('Сканирование источников успешно завершено');
    }, 25000);

    it('handles /status in VK without triggering scan', async () => {
      const resStatus = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/status' });
      expect(resStatus.ok).toBe(true);
      expect(resStatus.type).toBe('status');
      expect(resStatus.reply.message).toContain('VK Bot: Онлайн');
      expect(resStatus.reply.message).toContain('Telegram Bot');
    });

    it('handles /site in VK with Mini App and web links', async () => {
      const resSite = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/site' });
      expect(resSite.ok).toBe(true);
      expect(resSite.type).toBe('site');
      expect(resSite.reply.message).toContain('VK Mini App');
      expect(resSite.reply.message).toContain('Telegram-бот');
    });

    it('handles /vacancies with direction and company arguments in VK', async () => {
      const resDir = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/vacancies mobile' });
      expect(resDir.ok).toBe(true);
      expect(resDir.type).toBe('vacancies');
      expect(resDir.reply.message).toContain('Mobile');

      const resComp = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/vacancies directum' });
      expect(resComp.ok).toBe(true);
      expect(resComp.type).toBe('vacancies');
      expect(resComp.reply.message).toContain('Directum');
    });

    it('handles all 9 target companies in VK', async () => {
      const companies = ['t1', 'kontur', 'tbank', 'directum', 'yandex', 'ozon', 'sber', 'avito', 'vk'];
      for (const compId of companies) {
        const res = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: `/company_${compId}` });
        expect(res.ok).toBe(true);
        expect(res.type).toBe('company_details');
        expect(res.company).toBe(compId);
      }
    });

    it('handles numeric menu shortcuts 9 (id) and 8 (help)', async () => {
      // Reset menu state to main
      vkBot.userMenuState.set(String(mockPeerId), 'main');

      // 8 -> help
      const res8 = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '8' });
      expect(res8.ok).toBe(true);
      expect(res8.type).toBe('help');

      // 9 -> id
      const res9 = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '9' });
      expect(res9.ok).toBe(true);
      expect(res9.type).toBe('id');
    });

    it('handles /tg, /vk, "веб", and Russian prefix vacancies in VK', async () => {
      // /tg
      const resTg = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/tg' });
      expect(resTg.ok).toBe(true);
      expect(resTg.type).toBe('tg');
      expect(resTg.reply.message).toContain('Telegram');

      // /vk
      const resVk = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: '/vk' });
      expect(resVk.ok).toBe(true);
      expect(resVk.type).toBe('vk');

      // 'веб' must open site
      const resWeb = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: 'веб' });
      expect(resWeb.ok).toBe(true);
      expect(resWeb.type).toBe('site');

      // Russian prefix: 'стажировки frontend'
      const resPref = await vkBot.handleVkMessage({ peer_id: mockPeerId, text: 'стажировки frontend' });
      expect(resPref.ok).toBe(true);
      expect(resPref.type).toBe('vacancies');
    });
  });

  describe('4. Full Cross-Platform Feature Parity Matrix', () => {
    it('both bots support the complete list of 13 functional commands', async () => {
      const commands = [
        'start',
        'vacancies',
        'companies',
        'roadmaps',
        'questions',
        'subscribe',
        'unsubscribe',
        'id',
        'status',
        'site',
        'help',
        'vk',
        'tg',
      ];

      for (const cmd of commands) {
        const tgRes = await tgBot.handleMessage({
          chat: { id: 123000 },
          text: `/${cmd}`,
          from: { username: 'testuser', first_name: 'Тестер' },
        });
        expect(tgRes.ok).toBe(true);
        expect(tgRes.type).toBeDefined();

        const vkRes = await vkBot.handleVkMessage({
          peer_id: 123000,
          text: `/${cmd}`,
        });
        expect(vkRes.ok).toBe(true);
        expect(vkRes.type).toBeDefined();
      }
    }, 30000);

    it('both bots synchronize subscriber persistence and offline resilience', async () => {
      const testId = 445566;

      // TG subscriber
      const tgSub = await tgBot.registerTgSubscriber(testId, { username: 'tester_parity', first_name: 'Тестер' });
      expect(tgSub.chat_id).toBe(String(testId));
      expect(tgSub.is_active).toBe(true);

      const tgUnsub = await tgBot.unregisterTgSubscriber(testId);
      expect(typeof tgUnsub).toBe('boolean');

      // VK subscriber
      const vkSub = await vkBot.registerVkSubscriber(testId, { first_name: 'Тестер VK' });
      expect(vkSub.peer_id).toBe(String(testId));
      expect(vkSub.is_active).toBe(true);

      const vkUnsub = await vkBot.unregisterVkSubscriber(testId);
      expect(vkUnsub).toBe(true);
    }, 30000);

    it('verifies that Telegram bot isolates VK subscribers and never sends push to vk_ IDs', async () => {
      // Register a VK subscriber with vk_ prefix in memory
      const vkPeerId = 998877;
      await vkBot.registerVkSubscriber(vkPeerId, { first_name: 'VK Tester' });

      // In tg_subscriptions, VK subscribers have prefix "vk_"
      // Verify that tgSubscribers only contains valid Telegram chat IDs
      for (const [chatId] of tgBot.tgSubscribers.entries()) {
        expect(String(chatId).startsWith('vk_')).toBe(false);
      }
    });

    it('validates unified subscription service and VK push preference filtering', async () => {
      const {
        normalizeVkChatId,
        stripVkPrefix,
        saveUnifiedSubscription,
      } = await import('../services/subscriptionService');

      // Test normalization
      expect(normalizeVkChatId('12345')).toBe('vk_12345');
      expect(normalizeVkChatId('vk_12345')).toBe('vk_12345');
      expect(stripVkPrefix('vk_12345')).toBe('12345');
      expect(stripVkPrefix('12345')).toBe('12345');

      // Test saving unified VK subscription
      const saveRes = await saveUnifiedSubscription({
        platform: 'vk',
        id: '556677',
        username: 'vk_user',
        firstName: 'Виктор',
        directions: ['frontend'],
        subTracks: ['react'],
      });
      expect(saveRes.success).toBe(true);
      expect(saveRes.subscription.chat_id).toBe('vk_556677');
      expect(saveRes.subscription.directions).toEqual(['frontend']);

      // Isolate subscriber map for deterministic preference filtering check
      const savedSubs = new Map(vkBot.vkSubscribers);
      vkBot.vkSubscribers.clear();
      vkBot.clearVkNotifiedCache();

      // Register subscriber with only 'frontend' direction
      await vkBot.registerVkSubscriber('556677', {
        first_name: 'Виктор',
        directions: ['frontend'],
        sub_tracks: ['react'],
      });

      // Vacancy with 'backend' should NOT be delivered to frontend subscriber
      const backendVac = {
        id: 'vac-backend-999',
        company: 'Т-Банк',
        title: 'Стажёр Go / Python',
        salary: '100 000 ₽',
        format: 'Удаленно',
        directionId: 'backend',
        subTrackId: 'golang',
      };
      const sentBackend = await vkBot.notifyVkSubscribers([backendVac]);
      expect(sentBackend).toBe(0);

      // Vacancy with 'frontend' SHOULD be delivered
      const frontendVac = {
        id: 'vac-frontend-999',
        company: 'Яндекс',
        title: 'Стажёр Frontend (React)',
        salary: '110 000 ₽',
        format: 'Удаленно',
        directionId: 'frontend',
        subTrackId: 'react',
      };
      const sentFrontend = await vkBot.notifyVkSubscribers([frontendVac]);
      expect(sentFrontend).toBeGreaterThanOrEqual(1);

      // Restore subscribers map
      vkBot.vkSubscribers.clear();
      for (const [k, v] of savedSubs.entries()) {
        vkBot.vkSubscribers.set(k, v);
      }
    });

    it('verifies isMessagesFromGroupAllowed and sendVkNotification helpers', async () => {
      // 1. isMessagesFromGroupAllowed
      const allowedRes = await vkBot.isMessagesFromGroupAllowed('vk_123456');
      expect(allowedRes.ok).toBe(true);
      expect(typeof allowedRes.is_allowed).toBe('boolean');

      // 2. sendVkNotification without token in test mode
      const sendRes = await vkBot.sendVkNotification('vk_123456', '<b>Жирный текст</b> и ссылка <a href="https://example.com">Тут</a>');
      expect(sendRes.ok).toBe(true);
      expect(sendRes.messageId).toBeDefined();

      // 3. sendVkNotification validates empty peer_id
      const emptyRes = await vkBot.sendVkNotification('', 'Тест');
      expect(emptyRes.ok).toBe(false);
      expect(emptyRes.error).toBeDefined();
    });

    it('verifies that subscribers with empty or null directions receive all vacancies', async () => {
      const savedSubs = new Map(vkBot.vkSubscribers);
      vkBot.vkSubscribers.clear();
      vkBot.clearVkNotifiedCache();

      // Register subscriber with empty directions array
      await vkBot.registerVkSubscriber('112233', {
        first_name: 'Всеядный Студент',
        directions: [],
        sub_tracks: [],
      });

      const anyVac = {
        id: 'vac-all-101',
        company: 'Ozon',
        title: 'Стажёр Аналитик',
        salary: '100 000 ₽',
        format: 'Удаленно',
        directionId: 'data_science',
      };

      const deliveredCount = await vkBot.notifyVkSubscribers([anyVac]);
      expect(deliveredCount).toBeGreaterThanOrEqual(1);

      // Restore subscribers
      vkBot.vkSubscribers.clear();
      for (const [k, v] of savedSubs.entries()) {
        vkBot.vkSubscribers.set(k, v);
      }
    });

    it('validates /id and /status commands reflect active subscribers correctly', async () => {
      // Ensure /id and /status succeed
      const idRes = await vkBot.handleVkMessage({ peer_id: 123456, text: '/id' });
      expect(idRes.ok).toBe(true);
      expect(idRes.reply.message).toContain('Ваш идентификатор ВКонтакте');

      const statusRes = await vkBot.handleVkMessage({ peer_id: 123456, text: '/status' });
      expect(statusRes.ok).toBe(true);
      expect(statusRes.reply.message).toContain('Статус сервиса IT-Старт');
      expect(statusRes.reply.message).toContain('Активных подписчиков в VK');
    });

    it('supports interactive /notifications configuration, direction toggles, fintech filter and pagination in both bots', async () => {
      const tgChatId = 654321;
      const vkPeerId = 654321;

      // 1. Telegram /notifications & toggle push + direction
      const tgNotifyInit = await tgBot.handleMessage({
        chat: { id: tgChatId },
        text: '/notifications',
        from: { first_name: 'Тимур', username: 'timur_dev' },
      });
      expect(tgNotifyInit.ok).toBe(true);
      expect(tgNotifyInit.type).toBe('notifications');

      const tgToggleOn = await tgBot.handleCallbackQuery({
        id: 'cb_notify_toggle',
        message: { chat: { id: tgChatId }, message_id: 10 },
        from: { first_name: 'Тимур', username: 'timur_dev' },
        data: 'notify:toggle',
      });
      expect(tgToggleOn.ok).toBe(true);
      expect(tgToggleOn.prefs.is_active).toBe(true);

      const tgRemoveFrontend = await tgBot.handleCallbackQuery({
        id: 'cb_notify_dir',
        message: { chat: { id: tgChatId }, message_id: 10 },
        from: { first_name: 'Тимур', username: 'timur_dev' },
        data: 'notify:dir:frontend',
      });
      expect(tgRemoveFrontend.ok).toBe(true);
      expect(tgRemoveFrontend.prefs.directions).not.toContain('frontend');

      // Regular /start should preserve saved preferences
      await tgBot.handleMessage({
        chat: { id: tgChatId },
        text: '/start',
        from: { first_name: 'Тимур', username: 'timur_dev' },
      });
      const preservedTg = await tgBot.getTgUserPrefs(tgChatId);
      expect(preservedTg.is_active).toBe(true);
      expect(preservedTg.directions).not.toContain('frontend');

      // 2. VK /notifications & toggle push + direction + button count limit (<= 10)
      const vkNotifyInit = await vkBot.handleVkMessage({
        peer_id: vkPeerId,
        text: '/notifications',
      });
      expect(vkNotifyInit.ok).toBe(true);
      expect(vkNotifyInit.type).toBe('notifications');

      const vkKb = JSON.parse(vkNotifyInit.reply.keyboard);
      const totalVkNotifyBtns = vkKb.buttons.flat().length;
      expect(totalVkNotifyBtns).toBeLessThanOrEqual(10);

      const vkToggleOn = await vkBot.handleVkMessage({
        peer_id: vkPeerId,
        payload: JSON.stringify({ cmd: 'notify_toggle' }),
      });
      expect(vkToggleOn.ok).toBe(true);
      expect(vkToggleOn.prefs.is_active).toBe(true);

      const vkToggleDir = await vkBot.handleVkMessage({
        peer_id: vkPeerId,
        payload: JSON.stringify({ cmd: 'notify_dir', id: 'backend' }),
      });
      expect(vkToggleDir.ok).toBe(true);
      expect(vkToggleDir.prefs.directions).not.toContain('backend');

      // 3. Fintech & source filters in TG & VK
      const tgFintech = await tgBot.sendVacancies(tgChatId, 'fintech', 0, 'all');
      expect(tgFintech.ok).toBe(true);
      expect(tgFintech.filter).toBe('fintech');

      const vkFintech = await vkBot.handleVkMessage({
        peer_id: vkPeerId,
        payload: JSON.stringify({ cmd: 'vacancies', filter: 'fintech', source: 'all', page: 0 }),
      });
      expect(vkFintech.ok).toBe(true);
      expect(vkFintech.type).toBe('vacancies');
      expect(vkFintech.count).toBeGreaterThan(0);
      expect(vkFintech.reply.message).toContain('Финтех');

      const vkTelegram = await vkBot.handleVkMessage({
        peer_id: vkPeerId,
        payload: JSON.stringify({ cmd: 'vacancies', filter: 'all', source: 'telegram', page: 0 }),
      });
      expect(vkTelegram.ok).toBe(true);
      expect(vkTelegram.reply.message).toContain('Telegram');
    });

    it('sends deadline reminders for 7, 3, 1, 0 days with deduplication and handles /deadlines in TG & VK', async () => {
      tgBot.clearDeadlineRemindersCache();

      const now = new Date('2026-12-09T12:00:00.000Z');
      expect(tgBot.computeDaysLeftToDeadline('2026-12-16T23:59:59.000Z', now)).toBe(7);
      expect(tgBot.computeDaysLeftToDeadline('2026-12-12T20:59:59.000Z', now)).toBe(3);
      expect(tgBot.computeDaysLeftToDeadline('2026-12-10T12:00:00.000Z', now)).toBe(1);
      expect(tgBot.computeDaysLeftToDeadline('2026-12-09', now)).toBe(0);

      const encodeApp = (app: Record<string, any>) => `__app__:${JSON.stringify(app)}`;
      const mockRows = [
        {
          user_key: '100500',
          saved_internships: [
            encodeApp({ vacancyId: 'd7', title: 'Frontend Vue', company: 'Т-Банк', deadlineDate: '2026-12-16T23:59:59.000Z', status: 'applied' }),
            encodeApp({ vacancyId: 'd3', title: 'Backend Go', company: 'Яндекс', deadlineDate: '2026-12-12T20:59:59.000Z', status: 'testing' }),
            encodeApp({ vacancyId: 'd5', title: 'Skipped 5 days', company: 'Сбер', deadlineDate: '2026-12-14', status: 'applied' }),
            encodeApp({ vacancyId: 'doffer', title: 'Done offer', company: 'Ozon', deadlineDate: '2026-12-10', status: 'offer' }),
          ],
        },
        {
          user_key: 'vk_200600',
          saved_internships: [
            encodeApp({ vacancyId: 'd1', title: 'QA Auto', company: 'Контур', deadlineDate: '2026-12-10T12:00:00.000Z', status: 'applied' }),
            encodeApp({ vacancyId: 'd0', title: 'Python Dev', company: 'Авито', deadlineDate: '2026-12-09', status: 'interview' }),
            encodeApp({ vacancyId: 'drej', title: 'Rejected', company: 'VK', deadlineDate: '2026-12-09', status: 'rejected' }),
          ],
        },
        {
          user_key: 'anonymous',
          saved_internships: [
            encodeApp({ vacancyId: 'anon', title: 'Guest', company: 'Т1', deadlineDate: '2026-12-10', status: 'applied' }),
          ],
        },
        {
          user_key: '__sys_deadline_reminders__',
          saved_internships: ['rem:100500:other:2026-12-16:7'],
        },
      ];

      const tgSent: Array<{ id: string; days: number }> = [];
      const vkSent: Array<{ id: string; days: number }> = [];

      const res1 = await tgBot.checkAndSendDeadlineReminders({
        rows: mockRows,
        now,
        sendTg: async (id: string, _text: string, _app: any, days: number) => {
          tgSent.push({ id, days });
          return true;
        },
        sendVk: async (id: string, _text: string, _app: any, days: number) => {
          vkSent.push({ id, days });
          return true;
        },
      });

      expect(res1.sentTg).toBe(2);
      expect(res1.sentVk).toBe(2);
      expect(res1.sentTotal).toBe(4);
      expect(tgSent.map((x) => x.days).sort((a, b) => a - b)).toEqual([3, 7]);
      expect(vkSent.map((x) => x.days).sort((a, b) => a - b)).toEqual([0, 1]);

      // Second run must deduplicate all 4 reminders
      const res2 = await tgBot.checkAndSendDeadlineReminders({
        rows: mockRows,
        now,
        sendTg: async () => true,
        sendVk: async () => true,
      });
      expect(res2.sentTotal).toBe(0);

      // /deadlines command in TG & VK
      const tgDeadlines = await tgBot.handleMessage({
        chat: { id: 100500 },
        text: '/deadlines',
        from: { first_name: 'Тимур' },
      });
      expect(tgDeadlines.ok).toBe(true);
      expect(tgDeadlines.type).toBe('deadlines');

      const vkDeadlines = await vkBot.handleVkMessage({
        peer_id: 200600,
        text: '/deadlines',
      });
      expect(vkDeadlines.ok).toBe(true);
      expect(vkDeadlines.type).toBe('deadlines');
    });

    it('toggles notifications cleanly after clear and shows explicit subscribe/unsubscribe buttons in TG & VK', async () => {
      const tgId = 314159;
      const vkId = 314159;

      // Telegram: clear -> toggle ON restores all 6 directions -> toggle OFF disables pushes
      await tgBot.handleCallbackQuery({
        id: 'cb_tg_clear',
        message: { chat: { id: tgId }, message_id: 21 },
        from: { first_name: 'Тимур' },
        data: 'notify:clear',
      });
      let tgPrefs = await tgBot.getTgUserPrefs(tgId);
      expect(tgPrefs.is_active).toBe(false);
      expect(tgPrefs.directions).toEqual([]);

      const tgKbMuted = tgBot.buildTgNotificationKeyboard(tgId, tgPrefs);
      expect(JSON.stringify(tgKbMuted)).toContain('Подписаться на уведомления');

      const tgToggleOn = await tgBot.handleCallbackQuery({
        id: 'cb_tg_on',
        message: { chat: { id: tgId }, message_id: 21 },
        from: { first_name: 'Тимур' },
        data: 'notify:toggle',
      });
      expect(tgToggleOn.prefs.is_active).toBe(true);
      expect(tgToggleOn.prefs.directions.length).toBe(6);

      const tgKbActive = tgBot.buildTgNotificationKeyboard(tgId, tgToggleOn.prefs);
      expect(JSON.stringify(tgKbActive)).toContain('Отписаться от уведомлений');

      const tgToggleOff = await tgBot.handleCallbackQuery({
        id: 'cb_tg_off',
        message: { chat: { id: tgId }, message_id: 21 },
        from: { first_name: 'Тимур' },
        data: 'notify:toggle',
      });
      expect(tgToggleOff.prefs.is_active).toBe(false);

      // Telegram text phrases
      const tgTextSub = await tgBot.handleMessage({ chat: { id: tgId }, text: 'подписаться на уведомления' });
      expect(tgTextSub.ok).toBe(true);
      expect(tgTextSub.type).toBe('subscribe');
      const tgTextUnsub = await tgBot.handleMessage({ chat: { id: tgId }, text: 'отключить уведомления' });
      expect(tgTextUnsub.ok).toBe(true);
      expect(tgTextUnsub.type).toBe('unsubscribe');

      // VK: clear -> toggle ON restores all 6 directions -> toggle OFF disables pushes
      await vkBot.handleVkMessage({ peer_id: vkId, payload: JSON.stringify({ cmd: 'notify_clear' }) });
      let vkPrefs = await vkBot.getVkUserPrefs(vkId);
      expect(vkPrefs.is_active).toBe(false);
      expect(vkPrefs.directions).toEqual([]);
      expect(vkBot.buildVkNotificationKeyboard(vkPrefs)).toContain('Подписаться на уведомления');

      const vkToggleOn = await vkBot.handleVkMessage({
        peer_id: vkId,
        payload: JSON.stringify({ cmd: 'notify_toggle' }),
      });
      expect(vkToggleOn.prefs.is_active).toBe(true);
      expect(vkToggleOn.prefs.directions.length).toBe(6);
      expect(vkBot.buildVkNotificationKeyboard(vkToggleOn.prefs)).toContain('Отписаться от уведомлений');

      const vkToggleOff = await vkBot.handleVkMessage({
        peer_id: vkId,
        payload: JSON.stringify({ cmd: 'notify_toggle' }),
      });
      expect(vkToggleOff.prefs.is_active).toBe(false);

      // VK text phrases
      const vkTextSub = await vkBot.handleVkMessage({ peer_id: vkId, text: 'подписаться на уведомления' });
      expect(vkTextSub.ok).toBe(true);
      expect(vkTextSub.type).toBe('subscribed');
      const vkTextUnsub = await vkBot.handleVkMessage({ peer_id: vkId, text: 'отключить уведомления' });
      expect(vkTextUnsub.ok).toBe(true);
      expect(vkTextUnsub.type).toBe('unsubscribed');
    });
  });
});
