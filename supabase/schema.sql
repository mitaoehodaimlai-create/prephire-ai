-- ============================================================
--  PrepHire AI — Supabase Schema
--  Run this in: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- 1. ACCESS LOGS  (login / logout events)
CREATE TABLE IF NOT EXISTS access_logs (
  id              BIGSERIAL PRIMARY KEY,
  session_id      TEXT,
  name            TEXT,
  email           TEXT,
  role            TEXT,
  event           TEXT,          -- LOGIN | REGISTER | LOGOUT
  status          TEXT,
  user_agent      TEXT,
  login_time      TEXT,
  logout_time     TEXT,
  logged_at       TIMESTAMPTZ DEFAULT NOW()
);

-- 2. SESSION LOGS  (start / end of each interview session)
CREATE TABLE IF NOT EXISTS session_logs (
  id              BIGSERIAL PRIMARY KEY,
  session_id      TEXT,
  user_id         TEXT,
  name            TEXT,
  email           TEXT,
  domain          TEXT,
  level           TEXT,
  event           TEXT,          -- INTRO_START | SESSION_START | SESSION_END
  score           INT,
  duration        TEXT,
  warnings        INT,
  logged_at       TIMESTAMPTZ DEFAULT NOW()
);

-- 3. INTRO LOGS  (2-minute self-introduction)
CREATE TABLE IF NOT EXISTS intro_logs (
  id              BIGSERIAL PRIMARY KEY,
  session_id      TEXT,
  user_id         TEXT,
  name            TEXT,
  email           TEXT,
  domain          TEXT,
  level           TEXT,
  introduction    TEXT,
  timed_out       BOOLEAN DEFAULT FALSE,
  logged_at       TIMESTAMPTZ DEFAULT NOW()
);

-- 4. ANSWER LOGS  (each Q&A pair per session)
CREATE TABLE IF NOT EXISTS answer_logs (
  id              BIGSERIAL PRIMARY KEY,
  session_id      TEXT,
  user_id         TEXT,
  name            TEXT,
  email           TEXT,
  question_no     INT,
  question        TEXT,
  answer          TEXT,
  logged_at       TIMESTAMPTZ DEFAULT NOW()
);

-- 5. ANALYSIS REPORTS  (AI-generated scores after interview)
CREATE TABLE IF NOT EXISTS analysis_reports (
  id              BIGSERIAL PRIMARY KEY,
  session_id      TEXT,
  user_id         TEXT,
  name            TEXT,
  email           TEXT,
  role            TEXT,
  domain          TEXT,
  level           TEXT,
  duration        TEXT,
  overall_score   INT,
  technical       INT,
  communication   INT,
  confidence      INT,
  clarity         INT,
  relevance       INT,
  strengths       TEXT,
  improvements    TEXT,
  tip             TEXT,
  proctoring_warnings INT,
  proctoring_note TEXT,
  integrity_status TEXT,         -- CLEAN | MINOR_FLAGS | MULTIPLE_FLAGS
  logged_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ── INDEXES for fast dashboard queries ───────────────────────
CREATE INDEX IF NOT EXISTS idx_session_logs_email     ON session_logs(email);
CREATE INDEX IF NOT EXISTS idx_analysis_reports_email ON analysis_reports(email);
CREATE INDEX IF NOT EXISTS idx_answer_logs_session    ON answer_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_intro_logs_session     ON intro_logs(session_id);

-- ── Row Level Security (public read for dashboard, anon insert blocked) ──
ALTER TABLE access_logs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_logs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE intro_logs       ENABLE ROW LEVEL SECURITY;
ALTER TABLE answer_logs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_reports ENABLE ROW LEVEL SECURITY;

-- Service role (used by Netlify Function) bypasses RLS automatically.
-- If you want a Supabase dashboard user to read data, add:
-- CREATE POLICY "allow_read" ON analysis_reports FOR SELECT USING (true);
