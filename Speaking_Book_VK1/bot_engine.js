// ==========================================
// ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ И НАСТРОЙКИ
// ==========================================

const LOGGING_ENABLED = true;
const USE_SYNONYMS = false;

let replyHistory = [];
const MAX_HISTORY_STEPS = 50;
let usedResponsesHistory = [];
let taggedSentences = [];

// НОВОЕ: Карта соответствия слов и тегов (Теговые паспорта)
let wordTagMap = {};

// Базы для реставрации пунктуации и очистки хвостов
let validEndings = new Set();
let validCommas = new Set();
let validColons = new Set();
let validSemicolons = new Set();
let capitalizedWords = new Set();

// Глобальная переменная для готовности Az.js
let azReady = false;
const DICT_PATH = 'https://cdn.jsdelivr.net/npm/az@0.2.3/dicts';

const MEMORY_CONFIG = {
    history_depth: 4,
    ku_start: 1.0,
    ku_decay: 0.8,
    kb_start: 0.5,
    kb_decay: 0.2,
    kf: 0.5,
    min_pool_size: 6,
    max_pool_size: 12,
    shuffle_enabled: true,
    max_used_phrases: 50
};

const MARKOV_ORDER = 3;

let classifierReadyPromise = null;

function ensureClassifierReady() {
    if (typeof Classifier !== 'undefined' && Classifier.isReady) {
        return Promise.resolve(true);
    }
    if (classifierReadyPromise) {
        return classifierReadyPromise;
    }
    if (typeof Classifier === 'undefined') {
        return Promise.resolve(false);
    }

    log("[ML] Ожидание загрузки нейросети...");
    classifierReadyPromise = new Promise((resolve) => {
        if (typeof Classifier.init === 'function') {
            Classifier.init().then(() => {
                Classifier.isReady = true;
                log("[ML] Нейросеть готова.");
                resolve(true);
            }).catch((err) => {
                console.error("[ML] Ошибка инициализации:", err);
                resolve(false);
            });
        } else {
            Classifier.isReady = true;
            resolve(true);
        }
    });
    return classifierReadyPromise;
}

// ==========================================
// ДВИЖОК МАРКОВА (С СЕМАНТИЧЕСКИМ ВЕСОМ)
// ==========================================

// ==========================================
// ДВИЖОК МАРКОВА (ДИНАМИЧЕСКИЙ)
// ==========================================

class MarkovChain {
    constructor(order = 3) {
        this.order = order;
        this.chain = {}; // Здесь будет храниться текущая временная цепь
    }


    // НОВЫЙ МЕТОД: Обучение на объединенном тексте
trainOnSentences(sentencesArray) {
    this.chain = {}; // Очищаем старую цепь

    // 1. Складываем все предложения в один большой текст через пробел
    let rawText = sentencesArray.join(" ");

    // 2. Очищаем весь текст сразу (убираем теги и спецсимволы)
    const cleanText = rawText.replace(/#[a-z_]+/g, "")
                             .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()—–−«»""''…]/g, "");

    // 3. Разбиваем на слова
    const words = cleanText.toLowerCase().split(/\s+/).filter(w => w.length > 0);

    if (words.length <= this.order) {
        log(`[MARKOV] Слишком мало данных для обучения (${words.length} слов).`);
        return;
    }

    // 4. Обучаем цепь
    for (let i = 0; i < words.length - this.order; i++) {
        const key = words.slice(i, i + this.order).join(" ");
        const nextWord = words[i + this.order];

        if (!this.chain[key]) {
            this.chain[key] = [];
        }
        this.chain[key].push(nextWord);
    }

    log(`[MARKOV] Временная цепь обучена на ${words.length} словах.`);
}

    generate(startWords = null, maxLength = 50) {
        let keys = Object.keys(this.chain);
        if (keys.length === 0) return "Мои мысли рассеяны...";

        let currentKey;

        // Пытаемся начать с затравки, если она есть в цепи
        if (startWords && this.chain[startWords]) {
            currentKey = startWords;
        } else {
            // Если затравки нет или она не подходит, берем случайный ключ
            currentKey = keys[Math.floor(Math.random() * keys.length)];
        }

        let result = currentKey.split(" ");

        for (let i = 0; i < maxLength; i++) {
            const possibleNext = this.chain[currentKey];
            if (!possibleNext || possibleNext.length === 0) break;

            // Простой случайный выбор (так как мы уже отфильтровали текст по тегам)
            const nextWord = possibleNext[Math.floor(Math.random() * possibleNext.length)];
            result.push(nextWord);

            const newKeyArray = result.slice(result.length - this.order, result.length);
            currentKey = newKeyArray.join(" ");

            // Остановка на знаке препинания (если он вдруг просочился) или по длине
            if (nextWord.endsWith(".") || nextWord.endsWith("!") || nextWord.endsWith("?")) break;
        }

        let sentence = result.join(" ");
        // Делаем первую букву заглавной
        return sentence.charAt(0).toUpperCase() + sentence.slice(1);
    }
}

const bot = new MarkovChain(MARKOV_ORDER);

function getSentencesByTags(activeTags) {
    if (!activeTags || activeTags.length === 0) return [];

    let pool = [];

    for (let item of taggedSentences) {
        // Проверяем, есть ли хоть одно пересечение тегов
        const hasIntersection = item.tags.some(tag => activeTags.includes(tag));
        if (hasIntersection) {
            pool.push(item.text);
        }
    }

    log(`[CONTEXT] Найдено ${pool.length} фраз для тегов: [${activeTags.join(', ')}]`);
    return pool;
}

// ==========================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ==========================================

function normalizeText(text) {
    return text.toLowerCase()
               .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()—–−«»""''…]/g, "")
               .replace(/\s+/g, " ")
               .trim();
}

function log(message) {
    if (LOGGING_ENABLED && typeof console !== 'undefined') {
        console.log(message);
    }
}

function clearTails(response) {
    if (!response) return response;
    const originalWords = response.split(/\s+/);
    if (originalWords.length < 3) return response;
    const cleanWords = originalWords.map(w => w.toLowerCase().replace(/[^а-яёa-z0-9]/g, ""));
    let cutIndex = -1;
    for (let i = cleanWords.length - 1; i >= 2; i--) {
        const currentTail = [cleanWords[i-2], cleanWords[i-1], cleanWords[i]].join(" ");
        if (validEndings.has(currentTail)) {
            cutIndex = i;
            break;
        }
    }
    if (cutIndex === -1) return response;
    return originalWords.slice(0, cutIndex + 1).join(" ");
}

function restorePunctuation(text) {
    if (!text) return text;
    const words = text.split(/\s+/);
    if (words.length < 3) return text;
    const cleanWords = words.map(w => w.toLowerCase().replace(/[^а-яёa-z0-9]/g, ""));
    let resultWords = [...words];

    for (let i = 2; i < cleanWords.length; i++) {
        const tail = [cleanWords[i-2], cleanWords[i-1], cleanWords[i]].join(" ");
        if (validCommas.has(tail)) {
            if (i < cleanWords.length - 1 && !resultWords[i].includes(",")) resultWords[i] = resultWords[i] + ",";
        }
        else if (validColons.has(tail)) {
            if (!resultWords[i].includes(":")) resultWords[i] = resultWords[i] + ":";
        }
        else if (validSemicolons.has(tail)) {
            if (!resultWords[i].includes(";")) resultWords[i] = resultWords[i] + ";";
        }
    }

    for (let i = 2; i < cleanWords.length; i++) {
        const tail = [cleanWords[i-2], cleanWords[i-1], cleanWords[i]].join(" ");
        if (validEndings.has(tail)) {
            let word = resultWords[i];
            word = word.replace(/[.,;:!?]+$/, "") + ".";
            resultWords[i] = word;
            if (i + 1 < resultWords.length) {
                let nextWord = resultWords[i+1];
                resultWords[i+1] = nextWord.charAt(0).toUpperCase() + nextWord.slice(1);
            }
        }
    }

    let last = resultWords[resultWords.length - 1];
    if (!/[.!?]$/.test(last)) resultWords[resultWords.length - 1] = last + ".";
    if (resultWords.length > 0) resultWords[0] = resultWords[0].charAt(0).toUpperCase() + resultWords[0].slice(1);

    for (let i = 0; i < resultWords.length; i++) {
        const cleanWord = cleanWords[i];
        if (capitalizedWords.has(cleanWord)) {
            let originalWord = resultWords[i];
            const firstLetterMatch = originalWord.match(/[а-яёa-z]/i);
            if (firstLetterMatch) {
                const index = firstLetterMatch.index;
                const char = originalWord[index];
                resultWords[i] = originalWord.substring(0, index) + char.toUpperCase() + originalWord.substring(index + 1);
            }
        }
    }
    return resultWords.join(" ");
}

function buildAllBases(text) {
    const sentences = text.split(/[.!?]+/);
    sentences.forEach(sentence => {
        const words = sentence.toLowerCase()
            .replace(/[^а-яёa-z0-9\s]/g, "")
            .split(/\s+/)
            .filter(w => w.length > 0);
        if (words.length >= 3) validEndings.add(words.slice(-3).join(" "));
    });

    const tokens = text.split(/\s+/);
    for (let i = 0; i < tokens.length - 2; i++) {
        const w1 = tokens[i].toLowerCase().replace(/[^а-яёa-z0-9]/g, "");
        const w2 = tokens[i+1].toLowerCase().replace(/[^а-яёa-z0-9]/g, "");
        const w3_raw = tokens[i+2];
        const w3_clean = w3_raw.toLowerCase().replace(/[^а-яёa-z0-9]/g, "");
        if (!w1 || !w2 || !w3_clean) continue;
        const key = `${w1} ${w2} ${w3_clean}`;
        const lastChar = w3_raw.slice(-1);
        if (lastChar === ",") validCommas.add(key);
        else if (lastChar === ":") validColons.add(key);
        else if (lastChar === ";") validSemicolons.add(key);
    }

    capitalizedWords.clear();
    const allTokens = text.match(/[а-яёa-z]+|[.!?,;:]|#\S+|\s+/gi);
    if (allTokens) {
        let prevWasSentenceEnd = false;
        for (let i = 0; i < allTokens.length; i++) {
            const token = allTokens[i];
            if (/[.!?]$/.test(token)) { prevWasSentenceEnd = true; continue; }
            if (token.startsWith('#') || /^\s+$/.test(token)) continue;
            if (/^[а-яёa-z]+$/i.test(token)) {
                if (token[0] !== token[0].toLowerCase()) {
                    if (!prevWasSentenceEnd) capitalizedWords.add(token.toLowerCase());
                }
                prevWasSentenceEnd = false;
            }
        }
    }
    log(`[BASES] Построены базы пунктуации, окончаний и капитализации (${capitalizedWords.size} слов).`);
}

// Инициализация лемматизатора при старте
if (typeof Az !== 'undefined') {
    Az.Morph.init(DICT_PATH, function(err) {
        if (!err) {
            azReady = true;
            log("[SYSTEM] Лемматизатор Az.js готов.");
        }
    });
}

function getLemma(word) {
    if (!azReady || !word) return word.toLowerCase();
    try {
        const parses = Az.Morph(word);
        if (parses && parses.length > 0) {
            return parses[0].normalize().toString().toLowerCase();
        }
    } catch (e) {}
    return word.toLowerCase();
}

// ==========================================
// ДЕТЕКТОР ТЕГОВ (НА БАЗЕ НЕЙРОСЕТИ + FALLBACK)
// ==========================================

async function detect_tags_from_query(text) {
    if (!text) return [];

    const isMlAvailable = await ensureClassifierReady();
    if (isMlAvailable) {
        try {
            const predictions = await Classifier.classifyText(text);
            if (predictions.length > 0) {
                const tags = predictions.map(p => p.tag);
                log(`[ML] Теги через нейросеть: [${tags.join(', ')}] для "${text}"`);
                return predictions; // ← возвращаем [{tag, score}, ...], а не строки
            }
        } catch (e) { console.error("[ML] Ошибка инференса:", e); }
    } else {
        log(`[ML] Классификатор недоступен`);
    }

    // Fallback на правила — возвращаем с единичным скором
    if (typeof TAG_MAPPING === 'undefined') return [];
    const lowerText = text.toLowerCase();
    let foundTags = new Set();
    for (let tag in TAG_MAPPING) {
        const keywords = TAG_MAPPING[tag];
        for (let keyword of keywords) {
            if (lowerText.includes(keyword)) foundTags.add(tag);
        }
    }
    if (foundTags.size === 0) {
        const rawWords = text.match(/[а-яёa-z]+/gi) || [];
        const lemmas = new Set(rawWords.map(w => getLemma(w)));
        if (USE_SYNONYMS && typeof MINI_THESAURUS !== 'undefined') {
            lemmas.forEach(lemma => {
                if (MINI_THESAURUS[lemma]) MINI_THESAURUS[lemma].forEach(syn => lemmas.add(syn));
            });
        }
        for (let tag in TAG_MAPPING) {
            const cores = TAG_MAPPING[tag];
            const match = cores.find(core => lemmas.has(core.toLowerCase()));
            if (match) foundTags.add(tag);
        }
    }
    if (foundTags.size === 0) return [];
    const resultTags = Array.from(foundTags).map(tag => ({ tag, score: 1.0 }));
    log(`[RULES] Теги через правила: [${resultTags.map(t=>t.tag).join(', ')}]`);
    return resultTags;
}

function calculate_context_weights(history) {
    let weights = {};
    const relevantHistory = history.slice(-MEMORY_CONFIG.history_depth);
    for (let i = 0; i < relevantHistory.length; i++) {
        const msgIndex = relevantHistory.length - 1 - i;
        const msg = relevantHistory[msgIndex];
        let kStart, kDecay;
        if (msg.role === 'user') { kStart = MEMORY_CONFIG.ku_start; kDecay = MEMORY_CONFIG.ku_decay; }
        else { kStart = MEMORY_CONFIG.kb_start; kDecay = MEMORY_CONFIG.kb_decay; }
        const currentWeight = kStart * Math.pow(kDecay, i);
        if (msg.tags && msg.tags.length > 0) {
            msg.tags.forEach(tag => {
                if (!weights[tag]) weights[tag] = 0;
                weights[tag] += currentWeight;
            });
        }
    }
    return weights;
}

function buildTaggedBase(text) {
    taggedSentences = [];
    const lines = text.split('\n');
    let currentContent = "";
    let currentTags = [];
    for (let line of lines) {
        line = line.trim();
        if (!line) continue;
        if (line.includes('#')) {
            currentContent += " " + line.split('#')[0];
            const tagPart = line.split('#').slice(1).join(' ');
            const rawTags = tagPart.split(/[\s,]+/);
            rawTags.forEach(t => {
                const cleanTag = t.trim().toLowerCase();
                if (cleanTag && /^[a-z_]+$/.test(cleanTag)) currentTags.push(cleanTag);
            });
            if (currentContent.trim().length > 5 && currentTags.length > 0) {
                taggedSentences.push({ text: currentContent.trim(), tags: [...currentTags] });
            }
            currentContent = "";
            currentTags = [];
        } else {
            currentContent += " " + line;
        }
    }
    log(`[LOG] База тегов загружена: ${taggedSentences.length} фраз.`);
}

// НОВАЯ ФУНКЦИЯ: Построение карты тегов для слов
function buildWordTagMap(text) {
    wordTagMap = {}; // Очищаем перед построением
    const lines = text.split('\n');

    for (let line of lines) {
        line = line.trim();
        if (!line || !line.includes('#')) continue;

        // Извлекаем теги из строки
        const tagPart = line.split('#').slice(1).join(' ');
        const rawTags = tagPart.split(/[\s,]+/);
        const lineTags = rawTags.map(t => t.trim().toLowerCase()).filter(t => /^[a-z_]+$/.test(t));

        if (lineTags.length === 0) continue;

        // Извлекаем слова из текстовой части (до первого #)
        const textPart = line.split('#')[0];
        const words = textPart.toLowerCase()
            .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()—–−«»""''…]/g, "")
            .split(/\s+/)
            .filter(w => w.length > 0);

        // Присваиваем теги словам
        for (let word of words) {
            if (!wordTagMap[word]) wordTagMap[word] = new Set();
            lineTags.forEach(tag => wordTagMap[word].add(tag));
        }
    }

    // Преобразуем Sets в Arrays для удобства
    for (let word in wordTagMap) {
        wordTagMap[word] = Array.from(wordTagMap[word]);
    }

    log(`[WORD_MAP] Построена карта тегов для ${Object.keys(wordTagMap).length} уникальных слов.`);
}

function find_best_response_impl(userText, history, queryTags) {
    const historyWeights = calculate_context_weights(history);
    const finalWeights = { ...historyWeights };
    queryTags.forEach(tag => {
        if (!finalWeights[tag]) finalWeights[tag] = 0;
        finalWeights[tag] += 2.0;
    });

    let allCandidates = [];
    let maxScore = 0;
    taggedSentences.forEach(item => {
        let score = 0;
        item.tags.forEach(tag => { if (finalWeights[tag]) score += finalWeights[tag]; });
        if (score > 0) {
            const noise = Math.random() * 0.0001;
            score += noise;
            allCandidates.push({ text: item.text, score: score });
            if (score > maxScore) maxScore = score;
        }
    });

    if (allCandidates.length === 0) return null;
    const threshold = maxScore * MEMORY_CONFIG.kf;
    let viablePool = [];
    for (let c of allCandidates) {
        if (c.score < threshold) continue;
        const normText = normalizeText(c.text);
        const isUsed = usedResponsesHistory.includes(normText);
        if (!isUsed) viablePool.push(c);
    }
    if (viablePool.length === 0) {
        viablePool = allCandidates.filter(c => c.score >= threshold);
    }
    if (viablePool.length === 0) return null;

    viablePool.sort((a, b) => b.score - a.score);
    let poolSize = Math.floor(Math.random() * (MEMORY_CONFIG.max_pool_size - MEMORY_CONFIG.min_pool_size + 1)) + MEMORY_CONFIG.min_pool_size;
    if (poolSize > viablePool.length) poolSize = viablePool.length;
    let shortList = viablePool.slice(0, poolSize);
    if (MEMORY_CONFIG.shuffle_enabled && shortList.length > 1) shortList.sort(() => Math.random() - 0.5);

    if (shortList.length > 0) {
        const mainPhrase = shortList[0].text;
        const normalizedMain = normalizeText(mainPhrase);
        usedResponsesHistory.push(normalizedMain);
        if (usedResponsesHistory.length > MEMORY_CONFIG.max_used_phrases) {
            usedResponsesHistory = usedResponsesHistory.slice(-MEMORY_CONFIG.max_used_phrases);
        }
    }

    let anchorParts = [];
    shortList.forEach(candidate => anchorParts.push(candidate.text));
    return anchorParts.join(" ");
}

function findMarkovKey(anchorText, queryTagObjects) {
    if (!anchorText || !queryTagObjects || queryTagObjects.length === 0) return null;

    const sentences = anchorText.split(/[.!?]+/)
                                .map(s => s.trim())
                                .filter(s => s.length > 0);
    if (sentences.length === 0) return null;

    function deepClean(text) {
        return text.toLowerCase()
                   .replace(/#[a-z_]+/g, "")
                   .replace(/[^\w\sа-яё]/gi, "")
                   .replace(/\s+/g, " ")
                   .trim();
    }

    // Предварительно строим индекс: cleanText → Set тегов
    const baseIndex = new Map();
    for (const item of taggedSentences) {
        const key = deepClean(item.text);
        if (!baseIndex.has(key)) baseIndex.set(key, new Set());
        for (const tag of item.tags) baseIndex.get(key).add(tag);
    }

    // Ищем предложение якоря, соответствующее самому релевантному тегу
    for (const tagObj of queryTagObjects) {
        for (const sentence of sentences) {
            const normSentence = deepClean(sentence);
            if (!normSentence) continue;

            const tagsForSentence = baseIndex.get(normSentence);
            if (tagsForSentence && tagsForSentence.has(tagObj.tag)) {
                // Нашли совпадение для самого релевантного тега — возвращаем сразу
                const words = sentence.toLowerCase()
                    .replace(/[^а-яёa-z0-9\s]/g, "")
                    .split(/\s+/)
                    .filter(w => w.length > 0);
                if (words.length === 0) return null;
                return words.slice(0, MARKOV_ORDER).join(" ");
            }
        }
    }

    // Fallback: первое предложение из якоря
    const fallbackWords = sentences[0].toLowerCase()
        .replace(/[^а-яёa-z0-9\s]/g, "")
        .split(/\s+/)
        .filter(w => w.length > 0);
    if (fallbackWords.length === 0) return null;
    return fallbackWords.slice(0, MARKOV_ORDER).join(" ");
}

// ==========================================
// УПРАВЛЕНИЕ ИСТОРИЕЙ
// ==========================================

async function addToHistory(role, text) {
    if (!text) return;
    const tagObjects = await detect_tags_from_query(text);
    const tags = tagObjects.map(t => t.tag);
    replyHistory.push({ role, text, tags });
    if (replyHistory.length > MAX_HISTORY_STEPS) replyHistory.shift();
}

// ==========================================
// ГЛАВНАЯ ФУНКЦИЯ ОТВЕТА
// ==========================================

globalThis.getBotReplyDebug = async function(userText) {
    const lowerText = userText.toLowerCase();
    if (lowerText.includes("кто ты") || lowerText.includes("представься")) {
        return { text: "Я — Ведическая Королева. Я пришла принести гармонию и законы Прави.", debugInfo: null };
    }


    const queryTagObjects = await detect_tags_from_query(userText);
    const queryTags = queryTagObjects.map(t => t.tag);  // плоский массив для совместимости
    let debugLog = `🏷 Теги запроса: [${queryTagObjects.map(t => `${t.tag}(${t.score.toFixed(2)})`).join(', ')}]\n`;

    const anchor = find_best_response_impl(userText, replyHistory, queryTags);
    if (!anchor) {
        return { text: "Мои мысли требуют тишины...", debugInfo: debugLog + "❌ Ответ не найден" };
    }

    const contextSentences = getSentencesByTags(queryTags);
    if (contextSentences.length === 0) {
        return { text: "Мое молчание есть ответ на твой вопрос.", debugInfo: debugLog + "❌ Нет фраз по тегам" };
    }

    bot.trainOnSentences(contextSentences);

    // ← Передаём объекты со скорами, а не плоский массив
    let startKey = findMarkovKey(anchor, queryTagObjects);


    // debugLog += `Затравка:`;
    // debugLog += startKey;
    // debugLog += "\n"

    // ПЕРЕДАЕМ ТЕГИ В МАРКОВА
    let response = bot.generate(startKey, 60);

    // debugLog += `response:`;
    // debugLog += response

    response = clearTails(response);
    response = restorePunctuation(response);

    const normalizedResponse = normalizeText(response);
    if (usedResponsesHistory.includes(normalizedResponse)) {
        debugLog += `⚠️ Обнаружен повтор!`;
    }

    await addToHistory('bot', response);
    return { text: response, debugInfo: debugLog };
};

globalThis.getBotReply = async function(text) {
    const res = await getBotReplyDebug(text);
    return res.text;
};

globalThis.addUserToHistory = async function(text) { await addToHistory('user', text); };

globalThis.initBot = function(text) {
    // bot.train(text);
    buildAllBases(text);
    buildTaggedBase(text);
    buildWordTagMap(text); // НОВОЕ: Строим карту тегов
    return "OK";
};
