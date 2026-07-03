const cron = require('node-cron');
const path = require('path');
const fs = require('fs');
const logger = require('simple-node-logger');

const { caniasLogout, caniasLoginAndPersist } = require('../services/works');
const { loadSession, clearSession } = require('../services/auth');

// logs klasörü yoksa oluştur
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Dosya adı (uzantısız) - örn: caniasSessionRefresh
const currentFileName = path.basename(__filename, path.extname(__filename));

// Logger: hem dosyaya hem console'a yazsın
const log = logger.createSimpleLogger({
  logFilePath: path.join(logsDir, currentFileName + '.log'),
  timestampFormat: 'DD.MM.YYYY HH:mm:ss.SSS'
});
log.setLevel('info');

// İstersen console loglarını da aynen gör
function info(msg, meta) {
  log.info(msg, meta || '');
  console.log(msg, meta || '');
}
function warn(msg, meta) {
  log.warn(msg, meta || '');
  console.warn(msg, meta || '');
}
function error(msg, meta) {
  log.error(msg, meta || '');
  console.error(msg, meta || '');
}

// Pazartesi 00:00 (Europe/Istanbul)
cron.schedule('0 0 * * 1', async () => {
  info('[CRON] Canias session refresh started');

  try {
    const existingSession = loadSession();

    if (existingSession && existingSession.sessionId) {
      info('[CRON] Existing session found, logging out...', {
        sessionId: existingSession.sessionId
      });

      try {
        const logoutOk = await caniasLogout(existingSession.sessionId);
        if (logoutOk) {
          info('[CRON] Logout successful');
        } else {
          warn('[CRON] Logout returned unexpected value');
        }
      } catch (e) {
        warn('[CRON] Logout failed, continuing...', { message: e.message });
      }
    } else {
      info('[CRON] No existing session found');
    }

    clearSession();
    info('[CRON] Session file cleared');

    info('[CRON] Logging in again...');
    const newSession = await caniasLoginAndPersist(); // ✅ düzeltildi

    info('[CRON] New session created', {
      sessionId: newSession.sessionId,
      createdAt: newSession.createdAt
    });

    info('[CRON] Canias session refresh finished OK');
  } catch (err) {
    error('[CRON] Canias session refresh FAILED', { message: err.message });
  }
}, {
  timezone: 'Europe/Istanbul'
});

module.exports = {};
