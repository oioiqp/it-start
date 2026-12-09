/**
 * Standalone one-shot vacancy scraper, live URL verifier & Supabase cleaner.
 * Run manually via `npm run sync` or automatically on schedule via GitHub Actions.
 */
import {
  scanChannelsAndSyncSupabase,
  invalidateInternshipsCache,
  checkAndSendDeadlineReminders,
} from './bot.mjs';

async function main() {
  console.log('======================================================================');
  console.log('⚡ IT-Старт: Запуск парсера Telegram-каналов и сайтов + HTTP-проверки');
  console.log('======================================================================');

  invalidateInternshipsCache();
  const res = await scanChannelsAndSyncSupabase(false);

  if (process.env.TELEGRAM_BOT_TOKEN || process.env.VK_BOT_TOKEN || process.env.VK_GROUP_TOKEN) {
    const remRes = await checkAndSendDeadlineReminders();
    console.log(
      `🔔 Проверка дедлайнов: пользователей ${remRes.checkedUsers}, отправлено TG=${remRes.sentTg}, VK=${remRes.sentVk}, всего=${remRes.sentTotal}`
    );
  }

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`✅ Проверено Telegram-каналов: ${res.channelsChecked}`);
  console.log(`✅ Проверено карьерных сайтов/API: ${res.websitesChecked}`);
  console.log(`✅ Спарсено кандидатов до проверки: ${res.parsedCount}`);
  console.log(`✅ Прошли живую HTTP-проверку и сохранены в Supabase: ${res.savedCount}`);
  console.log('======================================================================');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Ошибка при синхронизации вакансий:', err);
  process.exit(1);
});
