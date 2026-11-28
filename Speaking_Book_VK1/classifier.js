// classifier.js
// Логика инференса BoW+MLP. Веса загружаются из classifier_model.js.
// Подключать ПОСЛЕ classifier_model.js и az.min.js.

const Classifier = (function () {
    const THRESHOLD = 0.005;

    let morphReady = false;
    let initPromise = null;

    const DICT_PATH = 'https://cdn.jsdelivr.net/npm/az@0.2.3/dicts';

    // === ЛЕММАТИЗАЦИЯ ===
    function lemmatizeWord(word) {
        try {
            const parses = Az.Morph(word);
            if (parses && parses.length > 0) {
                return parses[0].normalize().toString().toLowerCase();
            }
        } catch (e) {
            console.warn('Az.Morph error for:', word, e);
        }
        return word.toLowerCase();
    }

    // === BoW + L2-нормировка (совпадает с Python) ===
    function textToBow(text) {
        const words = text.match(/[а-яё]+/gi) || [];
        const m = CLASSIFIER_MODEL;
        const vec = new Float32Array(m.vocabSize);
        for (const w of words) {
            const lemma = lemmatizeWord(w);
            const idx = m.word2id[lemma];
            if (idx !== undefined) vec[idx] = 1.0;
        }
        // L2-нормировка
        let normSq = 0;
        for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
        const norm = Math.sqrt(normSq);
        if (norm > 0) {
            for (let i = 0; i < vec.length; i++) vec[i] /= norm;
        }
        return vec;
    }

    // === Прямой проход MLP (чистый JS, без ONNX) ===
    function forward(inputVec) {
        const m = CLASSIFIER_MODEL;
        const w1 = m.weights.fc1_w;   // [hidden][vocab]
        const b1 = m.weights.fc1_b;   // [hidden]
        const w2 = m.weights.fc2_w;   // [tags][hidden]
        const b2 = m.weights.fc2_b;   // [tags]

        // Слой 1: ReLU(W1·x + b1)
        const hidden = new Float32Array(m.hiddenSize);
        for (let j = 0; j < m.hiddenSize; j++) {
            let sum = b1[j];
            const row = w1[j];
            for (let i = 0; i < m.vocabSize; i++) {
                if (inputVec[i] !== 0) {       // оптимизация: BoW разреженный
                    sum += row[i] * inputVec[i];
                }
            }
            hidden[j] = sum > 0 ? sum : 0;     // ReLU
        }

        // Слой 2: W2·h + b2 (логиты)
        const logits = new Float32Array(m.numTags);
        for (let k = 0; k < m.numTags; k++) {
            let sum = b2[k];
            const row = w2[k];
            for (let j = 0; j < m.hiddenSize; j++) {
                if (hidden[j] !== 0) {          // оптимизация: после ReLU много нулей
                    sum += row[j] * hidden[j];
                }
            }
            logits[k] = sum;
        }

        return logits;
    }

    // === Инициализация морфологии ===
    function init() {
        if (initPromise) return initPromise;
        initPromise = (async () => {
            await new Promise((resolve, reject) => {
                Az.Morph.init(DICT_PATH, (err) => {
                    if (err) reject(err);
                    else { morphReady = true; resolve(); }
                });
            });
        })();
        return initPromise;
    }

    // === Классификация ===
    async function classifyText(text) {
        await init();
        const bow = textToBow(text);
        const logits = forward(bow);
        const m = CLASSIFIER_MODEL;
        const predicted = [];

        for (let i = 0; i < m.numTags; i++) {
            const prob = 1 / (1 + Math.exp(-logits[i]));
            if (prob > THRESHOLD)  {
                predicted.push({ tag: m.tags[i], score: prob });
            }
        }
        return predicted.sort((a, b) => b.score - a.score);
    }

    function getTags() {
        return CLASSIFIER_MODEL.tags;
    }

    return { init, classifyText, getTags };
})();
