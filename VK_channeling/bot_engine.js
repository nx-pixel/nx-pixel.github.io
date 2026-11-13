// ==========================================
// ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ И НАСТРОЙКИ
// ==========================================

const LOGGING_ENABLED = true;

let replyHistory = [];
const MAX_HISTORY_STEPS = 10;
let usedResponsesHistory = [];
let taggedSentences = [];

// Базы для реставрации пунктуации и очистки хвостов
let validEndings = new Set();
let validCommas = new Set();
let validColons = new Set();
let validSemicolons = new Set();
let capitalizedWords = new Set();

const MEMORY_CONFIG = {
    history_depth: 4,
    ku_start: 1.0,
    ku_decay: 0.8,
    kb_start: 0.5,
    kb_decay: 0.0,
    kf: 0.8,
    min_pool_size: 6,
    max_pool_size: 12,
    shuffle_enabled: true,
    max_used_phrases: 50
};

// ==========================================
// ДВИЖОК МАРКОВА
// ==========================================

class MarkovChain {
    constructor(order = 3) {
        this.order = order;
        this.chain = {};
    }

    train(text) {
        // Очистка от тегов перед обучением
        const cleanText = text.replace(/#[a-z_]+/g, "");
        const words = cleanText.toLowerCase()
            .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g,"")
            .split(/\s+/)
            .filter(w => w.length > 0);

        for (let i = 0; i < words.length - this.order; i++) {
            const key = words.slice(i, i + this.order).join(" ");
            const nextWord = words[i + this.order];

            if (!this.chain[key]) {
                this.chain[key] = [];
            }
            this.chain[key].push(nextWord);
        }
        log(`[MARKOV] Обучено на ${words.length} словах.`);
    }

    generate(startWords = null, maxLength = 50) {
        let keys = Object.keys(this.chain);
        if (keys.length === 0) return "Я еще не обучилась.";

        let currentKey;
        if (startWords && this.chain[startWords]) {
            currentKey = startWords;
        } else {
            currentKey = keys[Math.floor(Math.random() * keys.length)];
        }

        let result = currentKey.split(" ");

        for (let i = 0; i < maxLength; i++) {
            const possibleNext = this.chain[currentKey];
            if (!possibleNext || possibleNext.length === 0) break;

            const nextWord = possibleNext[Math.floor(Math.random() * possibleNext.length)];
            result.push(nextWord);

            const newKeyArray = result.slice(result.length - this.order, result.length);
            currentKey = newKeyArray.join(" ");

            if (nextWord.endsWith(".") || nextWord.endsWith("!")) break;
        }

        let sentence = result.join(" ");
        return sentence.charAt(0).toUpperCase() + sentence.slice(1);
    }
}

const bot = new MarkovChain(3);

// ==========================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ (Нормализация, Очистка, Пунктуация)
// ==========================================

function normalizeText(text) {
    return text.toLowerCase()
               .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, "")
               .replace(/\s+/g, " ")
               .trim();
}

function log(message) {
    if (LOGGING_ENABLED && typeof console !== 'undefined') {
        console.log(message);
    }
}

// --- РАБОЧАЯ ВЕРСИЯ CLEAR TAILS ---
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

// --- РАБОЧАЯ ВЕРСИЯ RESTORE PUNCTUATION ---
function restorePunctuation(text) {
    if (!text) return text;

    const words = text.split(/\s+/);
    if (words.length < 3) return text;

    const cleanWords = words.map(w => w.toLowerCase().replace(/[^а-яёa-z0-9]/g, ""));
    let resultWords = [...words];

    // Запятые и внутренние знаки
    for (let i = 2; i < cleanWords.length; i++) {
        const tail = [cleanWords[i-2], cleanWords[i-1], cleanWords[i]].join(" ");

        if (validCommas.has(tail)) {
            if (i < cleanWords.length - 1 && !resultWords[i].includes(",")) {
                resultWords[i] = resultWords[i] + ",";
            }
        }
        else if (validColons.has(tail)) {
            if (!resultWords[i].includes(":")) {
                resultWords[i] = resultWords[i] + ":";
            }
        }
        else if (validSemicolons.has(tail)) {
            if (!resultWords[i].includes(";")) {
                resultWords[i] = resultWords[i] + ";";
            }
        }
    }

    // Точки и заглавные буквы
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
    if (!/[.!?]$/.test(last)) {
        resultWords[resultWords.length - 1] = last + ".";
    }

    if (resultWords.length > 0) {
        resultWords[0] = resultWords[0].charAt(0).toUpperCase() + resultWords[0].slice(1);
    }
	
	// НОВОЕ: Восстановление больших букв для имен собственных и специфичных терминов
    for (let i = 0; i < resultWords.length; i++) {
        const cleanWord = cleanWords[i]; // уже в нижнем регистре без знаков
        if (capitalizedWords.has(cleanWord)) {
            // Берем оригинальное слово из resultWords, чтобы сохранить знаки препинания
            let originalWord = resultWords[i];
            // Находим первую букву и делаем её большой
            // Учитываем, что слово может начинаться с кавычки или другого символа, но обычно это буква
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

// --- ПОСТРОЕНИЕ БАЗ ДЛЯ ПУНКТУАЦИИ ---
function buildAllBases(text) {
    // База для окончаний (точки)
    const sentences = text.split(/[.!?]+/);
    sentences.forEach(sentence => {
        const words = sentence.toLowerCase()
            .replace(/[^а-яёa-z0-9\s]/g, "")
            .split(/\s+/)
            .filter(w => w.length > 0);
        if (words.length >= 3) {
            validEndings.add(words.slice(-3).join(" "));
        }
    });

    // База для пунктуации (запятые, двоеточия)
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
	
	/// 3. НОВОЕ: Сбор слов с большой буквы (Имена собственные)
    // Используем более умный парсинг, чтобы видеть знаки препинания сквозь теги
    capitalizedWords.clear(); // Очищаем перед заполнением
    
    // Разбиваем текст на токены: слова, знаки препинания, теги, пробелы
    // Это регулярное выражение захватывает:
    // 1. Слова (рус/лат)
    // 2. Знаки препинания (.!?,;:)
    // 3. Теги (#...)
    // 4. Пробелы/переносы
    const allTokens = text.match(/[а-яёa-z]+|[.!?,;:]|#\S+|\s+/gi);
    
    if (allTokens) {
        let prevWasSentenceEnd = false; // Флаг: было ли предыдущее значимое событие концом предложения

        for (let i = 0; i < allTokens.length; i++) {
            const token = allTokens[i];
            
            // Если токен - знак конца предложения, ставим флаг
            if (/[.!?]$/.test(token)) {
                prevWasSentenceEnd = true;
                continue;
            }
            
            // Если токен - тег или пробел, просто пропускаем, не сбрасывая флаг
            if (token.startsWith('#') || /^\s+$/.test(token)) {
                continue;
            }
            
            // Если токен - слово
            if (/^[а-яёa-z]+$/i.test(token)) {
                // Проверяем, начинается ли оно с большой буквы
                if (token[0] !== token[0].toLowerCase()) {
                    // Если ПЕРЕД этим словом НЕ было конца предложения (учитывая пропуск тегов),
                    // значит это имя собственное или важный термин
                    if (!prevWasSentenceEnd) {
                        capitalizedWords.add(token.toLowerCase());
                    }
                }
                
                // Сбрасываем флаг после любого слова, так как следующее слово уже не может быть 
                // первым после этой конкретной точки (если только между ними не будет новой точки)
                prevWasSentenceEnd = false;
            }
        }
    }

    log(`[BASES] Построены базы пунктуации, окончаний и капитализации (${capitalizedWords.size} слов).`);
    if (LOGGING_ENABLED) {
        console.log("[DEBUG] Примеры слов с большой буквы:", Array.from(capitalizedWords).slice(0, 10));
    }
	
    log(`[BASES] Построены базы пунктуации и окончаний.`);
}

// ==========================================
// ЛОГИКА ТЕГОВ И ПОИСКА СМЫСЛОВОГО ЯКОРЯ
// ==========================================

function detect_tags_from_query(text) {
    if (!text || typeof TAG_MAPPING === 'undefined') return [];
    const lowerText = text.toLowerCase();
    const foundTags = new Set();
    for (let tag in TAG_MAPPING) {
        const keywords = TAG_MAPPING[tag];
        for (let keyword of keywords) {
            if (lowerText.includes(keyword)) {
                foundTags.add(tag);
            }
        }
    }
    return Array.from(foundTags);
}

function calculate_context_weights(history) {
    let weights = {};
    const relevantHistory = history.slice(-MEMORY_CONFIG.history_depth);
    for (let i = 0; i < relevantHistory.length; i++) {
        const msgIndex = relevantHistory.length - 1 - i;
        const msg = relevantHistory[msgIndex];
        let kStart, kDecay;
        if (msg.role === 'user') {
            kStart = MEMORY_CONFIG.ku_start;
            kDecay = MEMORY_CONFIG.ku_decay;
        } else {
            kStart = MEMORY_CONFIG.kb_start;
            kDecay = MEMORY_CONFIG.kb_decay;
        }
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

function find_best_response(userText, history) {
    const queryTags = detect_tags_from_query(userText);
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
        item.tags.forEach(tag => {
            if (finalWeights[tag]) score += finalWeights[tag];
        });
        if (score > 0) {
            const noise = Math.random() * 0.0001;
            score += noise;
            allCandidates.push({ text: item.text, score: score });
            if (score > maxScore) maxScore = score;
        }
    });

    if (allCandidates.length === 0) return null;

    // Фильтрация повторов
    const threshold = maxScore * MEMORY_CONFIG.kf;
    const usedSet = new Set(usedResponsesHistory);
    let viablePool = allCandidates.filter(c => c.score >= threshold && !usedSet.has(normalizeText(c.text)));

    if (viablePool.length === 0) viablePool = allCandidates.filter(c => c.score >= threshold);
    if (viablePool.length === 0) return null;

    viablePool.sort((a, b) => b.score - a.score);

    return viablePool[0].text;
}

function findMarkovKey(anchorText) {
    if (!anchorText) return null;
    const words = anchorText.toLowerCase()
        .replace(/[^а-яёa-z0-9\s]/g, "")
        .split(/\s+/)
        .filter(w => w.length > 0);

    if (words.length >= 3) {
        return words.slice(0, 3).join(" ");
    } else if (words.length > 0) {
        return words.join(" ");
    }
    return null;
}

// ==========================================
// ГЛАВНАЯ ФУНКЦИЯ ОТВЕТА
// ==========================================

// ==========================================
// ГЛАВНАЯ ФУНКЦИЯ ОТВЕТА (С ПЕРЕГЕНЕРАЦИЕЙ)
// ==========================================

function getTagBasedResponse(userText) {
    const lowerText = userText.toLowerCase();
    if (lowerText.includes("кто ты") || lowerText.includes("представься")) {
        return "Я — Ведическая Королева. Я пришла принести гармонию и законы Прави.";
    }

    let response = "";
    let attempts = 0;
    const MAX_ATTEMPTS = 12; // Максимум попыток перегенерации

    do {
        // 1. Находим смысловой якорь через теги
        const anchor = find_best_response(userText, replyHistory);
        
        // 2. Получаем затравку для Маркова
        let startKey = findMarkovKey(anchor);
        
        // 3. Генерируем ответ через Маркова
        response = bot.generate(startKey, 60);
        
        // 4. Постобработка (Очистка хвостов и Пунктуация)
        response = clearTails(response);
        response = restorePunctuation(response);

        // 5. ПРОВЕРКА НА ПОВТОР С ИСТОРИЕЙ
        const normalizedResponse = normalizeText(response);
        const isDuplicate = usedResponsesHistory.includes(normalizedResponse);
        
        if (isDuplicate) {
            log(`[RETRY] Обнаружен повтор! Попытка ${attempts + 1}/${MAX_ATTEMPTS}. Перегенерирую...`);
            attempts++;
        } else {
            break; // Если повтор не найден, выходим из цикла
        }

    } while (attempts < MAX_ATTEMPTS);

    // Если после всех попыток всё равно повтор — выдаем заглушку
    if (attempts >= MAX_ATTEMPTS) {
        log(`[WARN] Не удалось сгенерировать уникальный ответ за ${MAX_ATTEMPTS} попыток.`);
        response = "Мои мысли текут в русле дхармы, но сейчас они требуют тишины. Спроси про другое.";
    }

    // 6. Сохранение в историю
    addToHistory('bot', response);
    usedResponsesHistory.push(normalizeText(response));
    
    // Очистка истории повторов
    if (usedResponsesHistory.length > MEMORY_CONFIG.max_used_phrases) {
        usedResponsesHistory = usedResponsesHistory.slice(-MEMORY_CONFIG.max_used_phrases);
    }

    return response;
}

// ==========================================
// УПРАВЛЕНИЕ ИСТОРИЕЙ
// ==========================================

function addToHistory(role, text) {
    if (!text) return;
    const tags = detect_tags_from_query(text);
    replyHistory.push({ role: role, text: text, tags: tags });
    if (replyHistory.length > MAX_HISTORY_STEPS * 2) replyHistory.shift();
}

// ==========================================
// ЭКСПОРТ
// ==========================================
globalThis.getBotReply = getTagBasedResponse;
globalThis.addUserToHistory = function(text) { addToHistory('user', text); };

globalThis.initBot = function(text) {
    bot.train(text);          // Обучение Маркова (с очисткой тегов внутри класса)
    buildAllBases(text);      // Построение баз для пунктуации и очистки хвостов
    buildTaggedBase(text);    // Загрузка теговой базы
    return "OK";
};
