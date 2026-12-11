-- Языки: выбранный игроком (ru / en / tr / ka) и язык его Telegram (language_code) — на случай, если язык не выбран.
ALTER TABLE users ADD COLUMN lang TEXT;
ALTER TABLE users ADD COLUMN tg_lang TEXT;
