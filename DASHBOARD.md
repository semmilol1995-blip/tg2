# Дашборд «Смугастий»

Сайт працює разом із ботом в одному сервісі Railway. Відкривається на комп'ютері, айфоні й айпаді за однією адресою.

## 1. Файли
Завантажте всі файли з архіву в корінь репозиторію `tg2` поверх старих. Папки `logos` і `maps` не чіпайте, в архіві їх немає.

## 2. Запуск у Railway
1. **Volume** зі шляхом `/data`. Без нього історія та вхід зникатимуть після кожного оновлення.
2. **Settings → Networking → Generate Domain**. Це адреса дашборда.
3. **Variables**:

| Змінна | Що це |
|---|---|
| `TOKEN` | токен бота, уже є |
| `ADMIN_ID` | ваш ID, бот покаже його на `/id` |
| `CHANNEL_ID` | `@zbr4_cast` |
| `DATA_DIR` | `/data` |
| `DASH_PASSWORD` | пароль для входу, від 10 символів |
| `PUBLIC_URL` | адреса дашборда, наприклад `https://назва.up.railway.app` |
| `ANTHROPIC_API_KEY` | переклад новин та ідеї на тиждень, необов'язково |

Після цього вже працюють статистика Telegram, аналіз Telegram-каналів конкурентів, черга новин, розклад і публікація в канал.

**На айфоні чи айпаді:** відкрийте адресу в Safari, «Поділитися» → «На початковий екран».

## 3. Twitch (`zbr4_ua`)
На dev.twitch.tv/console створіть застосунок типу Confidential, OAuth Redirect URL: ваша адреса. Додайте `TWITCH_CLIENT_ID` і `TWITCH_CLIENT_SECRET`. Канал уже вписано, інший можна задати в `TWITCH_LOGIN`.

## 4. TikTok (`zbr4_cs2`)
1. На developers.tiktok.com створіть застосунок і в ньому Sandbox.
2. Додайте продукти Login Kit і Content Posting API та дозволи `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list`, `video.upload`.
3. Redirect URI: `https://ваша-адреса/auth/tiktok/callback`.
4. У Sandbox додайте свій акаунт у Target Users.
5. Додайте в Railway `TIKTOK_CLIENT_KEY` і `TIKTOK_CLIENT_SECRET`, потім у дашборді: Налаштування → Увійти через TikTok.

## 5. Ніша на YouTube (свій канал не потрібен)
У console.cloud.google.com створіть проєкт, увімкніть YouTube Data API v3, створіть API key і додайте його як `YOUTUBE_API_KEY`.

## 6. Свій YouTube, коли захочете
1. У тому самому проєкті увімкніть YouTube Analytics API.
2. Створіть OAuth client типу Web application, Redirect URI: `https://ваша-адреса/auth/google/callback`.
3. Переведіть екран згоди в стан In production, інакше вхід діятиме лише 7 днів.
4. Додайте `GOOGLE_CLIENT_ID` і `GOOGLE_CLIENT_SECRET`, потім Налаштування → Увійти через Google. Канал сам з'явиться на всіх екранах.

## Обмеження майданчиків
- **TikTok:** відео потрапляє в чернетки, останнє натискання робите в застосунку TikTok. Чужу статистику TikTok не віддає.
- **Twitch:** завантажувати відео через API не можна, тому там лише статистика.
- **Telegram:** бот надсилає відео до 50 МБ. Перегляди беруться з публічної сторінки каналу.
- **Середній онлайн Twitch** дашборд рахує сам, перевіряючи ефір що 5 хвилин.
- Історія підписників починається з дня запуску.

## Додаткові змінні
`MAX_VIDEO_MB` (типово 500), `YOUTUBE_CHANNEL` (показати канал без входу, лише разом із `YOUTUBE_API_KEY`).

Ключі зберігайте лише у Variables: репозиторій публічний.
