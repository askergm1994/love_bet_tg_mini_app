// Каталог мини-игр. Новая мини-игра = новый модуль с тем же набором функций
// (stages, questions, options, questionCount, validate, score, tiebreak) + строка здесь.
import knowMe from "./know_me/index.js";

export const GAMES = { [knowMe.id]: knowMe };

export const gameItem = id => `game:${id}`;
export const packItem = (id, pack) => `pack:${id}:${pack}`;
