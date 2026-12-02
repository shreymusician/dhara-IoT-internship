// Settings for the tests. Imported before anything else, so that nothing from
// your own server/.env changes how the tests behave. (Values set here win.)
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: '', // tests start their own throw-away database
  ADMIN_EMAIL: '',
  AI_ENABLED: 'false',
  AI_DAILY_LIMIT: '20',
  AI_ENCRYPTION_KEY: '11'.repeat(32), // a made-up key used only by tests
  AI_ENCRYPTION_KEY_VERSION: 'v1',
  AI_ENCRYPTION_OLD_KEYS: '',
  CLOUDFLARE_ACCOUNT_ID: '',
  CLOUDFLARE_MODEL: '@cf/meta/llama-3.1-8b-instruct-fast',
  BACKUP_PASSPHRASE: '',
  APP_TIMEZONE: 'Asia/Kolkata',
});
