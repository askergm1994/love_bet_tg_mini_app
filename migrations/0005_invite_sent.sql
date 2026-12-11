-- Партия считается начатой, когда создатель отправил приглашение (решение Гасана 2026-12-11).
-- До этого первым шагом у создателя идёт «Отправить приглашение». Старые игры считаем отправленными.
ALTER TABLE games ADD COLUMN invite_sent INTEGER NOT NULL DEFAULT 0;
UPDATE games SET invite_sent = 1;
