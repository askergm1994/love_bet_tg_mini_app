-- «Ставка на любовь»: начальная схема базы (Cloudflare D1 / SQLite)

-- Игроки. id = Telegram ID.
CREATE TABLE users (
  id             INTEGER PRIMARY KEY,
  first_name     TEXT NOT NULL DEFAULT '',
  username       TEXT,
  hearts         INTEGER NOT NULL DEFAULT 0,
  age_confirmed  INTEGER NOT NULL DEFAULT 0,
  referred_by    INTEGER,              -- кто пригласил нового игрока
  referral_paid  INTEGER NOT NULL DEFAULT 0,
  last_bonus_day TEXT,                 -- день (по Москве), когда взят ежедневный бонус
  created_at     INTEGER NOT NULL
);

-- Каждое движение сердечек: старт, бонус, покупка, приглашение, Stars.
CREATE TABLE ledger (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  delta      INTEGER NOT NULL,
  reason     TEXT NOT NULL,
  ref        TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX ledger_user ON ledger(user_id, id);

-- Купленные навсегда вещи: 'game:know_me', 'pack:know_me:pack2'.
CREATE TABLE purchases (
  user_id    INTEGER NOT NULL,
  item       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item)
);

-- Оплаты Telegram Stars (одна запись на платёж, повтор не начисляет второй раз).
CREATE TABLE payments (
  charge_id  TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  stars      INTEGER NOT NULL,
  hearts     INTEGER NOT NULL,
  payload    TEXT NOT NULL,
  refunded   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Игра пары. status: invited → setup → playing → finished (или expired / cancelled).
CREATE TABLE games (
  id           TEXT PRIMARY KEY,
  game_type    TEXT NOT NULL,          -- мини-игра, например 'know_me'
  pack         TEXT NOT NULL,          -- набор вопросов
  creator_id   INTEGER NOT NULL,
  partner_id   INTEGER,
  invite_code  TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL,
  first_id     INTEGER,                -- кто проходит каждый этап первым
  stage        INTEGER NOT NULL DEFAULT 0,
  result       TEXT,                   -- JSON: счёт, рулетка, тай-брейк, победитель
  prize_done   INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,       -- до этого времени приглашение можно принять
  accepted_at  INTEGER,
  finished_at  INTEGER
);
CREATE INDEX games_creator ON games(creator_id, created_at);
CREATE INDEX games_partner ON games(partner_id, created_at);

-- Игроки в игре и их ставки.
CREATE TABLE players (
  game_id      TEXT NOT NULL,
  user_id      INTEGER NOT NULL,
  stake_type   TEXT,                   -- money | chore | dinner | wish18
  stake_amount INTEGER,                -- только для money: 100 / 300 / 500 ₽
  confirmed    INTEGER NOT NULL DEFAULT 0,
  seen_result  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (game_id, user_id)
);

-- Ответы. kind — тип этапа мини-игры ('self' — о себе, 'guess' — угадывание).
CREATE TABLE answers (
  game_id  TEXT NOT NULL,
  user_id  INTEGER NOT NULL,
  kind     TEXT NOT NULL,
  q        INTEGER NOT NULL,
  value    TEXT NOT NULL,
  PRIMARY KEY (game_id, user_id, kind, q)
);
