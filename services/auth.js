const fs = require('fs');
const path = require('path');

const SESSION_FILE = path.join(__dirname, 'canias-session.json');

function loadSession() {
  try {
    if (!fs.existsSync(SESSION_FILE)) return null;
    const raw = fs.readFileSync(SESSION_FILE, 'utf8');
    const s = JSON.parse(raw);
    if (!s || !s.sessionId || !s.securityKey) return null;
    return s;
  } catch (e) {
    return null;
  }
}

function saveSession(session) {
  // session: { sessionId, securityKey, createdAt }
  fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), 'utf8');
}

function clearSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) fs.unlinkSync(SESSION_FILE);
  } catch (e) {}
}

module.exports = {
  loadSession,
  saveSession,
  clearSession
};
