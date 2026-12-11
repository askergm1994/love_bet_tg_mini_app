-- Каждый играет свою часть сразу, не дожидаясь партнёра:
-- прогресс игрока хранится у него, а не общим «этапом» игры.
ALTER TABLE players ADD COLUMN self_done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN guess_done INTEGER NOT NULL DEFAULT 0;
