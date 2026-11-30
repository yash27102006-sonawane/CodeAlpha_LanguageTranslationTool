(() => {
  "use strict";

  const TRANSLATE_API_URL = "/api/translate";
  const MAX_CHARS = 500;

  // Configurable list of personal names, brand names, and custom proper nouns
  // that must stay unchanged during translation. Users can add more terms here.
  const PROTECTED_TERMS = [
    "Yash",
    "Rahul",
    "Patil",
    "CodeAlpha"
  ];

  // Capitalized words that SHOULD be translated (not treated as protected personal names)
  const TRANSLATABLE_PROPER_NOUNS = new Set([
    "i",
    "ai",
    "ml",
    "it",
    "cs",
    "us",
    "uk",
    "eu",
    "un",
    "am",
    "pm",
    "ok",
    "tv",
    "pc",
    "api",
    "india",
    "germany",
    "france",
    "spain",
    "japan",
    "china",
    "america",
    "europe",
    "asia",
    "africa",
    "london",
    "munich",
    "cologne",
    "vienna",
    "zurich",
    "rome",
    "moscow",
    "delhi",
    "mumbai",
    "english",
    "german",
    "hindi",
    "gujarati",
    "marathi",
    "french",
    "spanish",
    "japanese",
    "indian",
    "american",
    "european",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december"
  ]);

  // Common lowercase words that should not be captured after "my name is ..."
  const NON_NAME_WORDS = new Set([
    "a",
    "an",
    "the",
    "not",
    "unknown",
    "secret",
    "still",
    "here",
    "there",
    "important",
    "written",
    "missing"
  ]);

  const INVALID_PLACEHOLDERS = new Set([
    "testvalue",
    "test",
    "null",
    "undefined"
  ]);

  const API_WARNING_PREFIXES = [
    "MYMEMORY WARNING",
    "PLEASE SELECT",
    "INVALID LANGUAGE PAIR",
    "QUERY LENGTH LIMIT EXCEEDED"
  ];

  const sourceLang = document.getElementById("sourceLang");
  const targetLang = document.getElementById("targetLang");

  const sourceText = document.getElementById("sourceText");
  const targetText = document.getElementById("targetText");

  const translateBtn = document.getElementById("translateBtn");
  const swapBtn = document.getElementById("swapBtn");
  const clearBtn = document.getElementById("clearBtn");
  const copyBtn = document.getElementById("copyBtn");

  const charCount = document.getElementById("charCount");
  const loadingIndicator = document.getElementById("loadingIndicator");

  const errorMessage = document.getElementById("errorMessage");
  const errorText = document.getElementById("errorText");
  const copyStatus = document.getElementById("copyStatus");
  const copyBtnText = document.getElementById("copyBtnText");

  const sourceLabel = document.getElementById("sourceLabel");
  const targetLabel = document.getElementById("targetLabel");

  // Supported languages and their ISO 639-1 API codes
  const languages = {
    en: "English",
    hi: "Hindi",
    gu: "Gujarati",
    mr: "Marathi",
    fr: "French",
    de: "German",
    es: "Spanish",
    ja: "Japanese"
  };

  let activeController = null;
  let copyFeedbackTimer = null;

  // Decode HTML entities returned by the API safely and normalize non-breaking spaces
  function decodeHTML(text) {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = text;
    return textarea.value.replace(/\u00A0/g, " ");
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Normalize text for comparing whether output is untranslated source text
  function normalizeForComparison(text) {
    return text
      .trim()
      .toLowerCase()
      .replace(/[\s.!?,;:"'¿¡…]+/g, " ")
      .trim();
  }

  function extractNumbers(text) {
    return text.match(/\d+/g) || [];
  }

  function preservesAllNumbers(sourceNumbers, candidateText) {
    if (sourceNumbers.length === 0) {
      return true;
    }
    return sourceNumbers.every((num) => candidateText.includes(num));
  }

  function isWarningOrPlaceholder(text) {
    const upper = text.toUpperCase();
    if (API_WARNING_PREFIXES.some((prefix) => upper.startsWith(prefix))) {
      return true;
    }
    return INVALID_PLACEHOLDERS.has(text.toLowerCase());
  }

  function isWordBoundary(text, start, end) {
    const charBefore = start > 0 ? text[start - 1] : "";
    const charAfter = end < text.length ? text[end] : "";
    const wordCharRegex = /[\p{L}\p{N}_]/u;
    return !wordCharRegex.test(charBefore) && !wordCharRegex.test(charAfter);
  }

  // Collect character ranges [start, end, originalText] for names and protected terms
  function findProtectedSpans(text, sourceLanguage) {
    const spans = [];

    function addSpan(start, end) {
      if (start >= end || !isWordBoundary(text, start, end)) {
        return;
      }
      const overlaps = spans.some(
        (existing) => !(end <= existing.start || start >= existing.end)
      );
      if (!overlaps) {
        spans.push({ start, end, original: text.slice(start, end) });
      }
    }

    // 1. Configurable PROTECTED_TERMS (longest first so multi-word names match intact)
    const sortedTerms = [...PROTECTED_TERMS]
      .filter((term) => typeof term === "string" && term.trim() !== "")
      .sort((a, b) => b.length - a.length);

    for (const term of sortedTerms) {
      const regex = new RegExp(escapeRegExp(term.trim()), "gi");
      let match;
      while ((match = regex.exec(text)) !== null) {
        addSpan(match.index, match.index + match[0].length);
      }
    }

    // 2. Contextual personal-name patterns (works for both English and German)
    const introRegex =
      /\b(?:my name is|his name is|her name is|your name is|mein name ist|ich heiße|ich heisse)\s+([^\s.,!?;:"'()[\]{}]+(?:\s+[A-Z\u00C0-\u017F][^\s.,!?;:"'()[\]{}]*){0,2})/gi;
    let introMatch;
    while ((introMatch = introRegex.exec(text)) !== null) {
      const nameChunk = introMatch[1];
      const firstWord = nameChunk.split(/\s+/)[0].toLowerCase();
      if (!NON_NAME_WORDS.has(firstWord) && !TRANSLATABLE_PROPER_NOUNS.has(firstWord)) {
        const chunkStart = introMatch.index + introMatch[0].lastIndexOf(nameChunk);
        addSpan(chunkStart, chunkStart + nameChunk.length);
      }
    }

    const titleRegex =
      /\b(?:Mr\.|Mrs\.|Ms\.|Miss|Dr\.|Prof\.|Herr|Frau)\s+([A-Z\u00C0-\u017F][^\s.,!?;:"'()[\]{}]*(?:\s+[A-Z\u00C0-\u017F][^\s.,!?;:"'()[\]{}]*){0,2})/g;
    let titleMatch;
    while ((titleMatch = titleRegex.exec(text)) !== null) {
      const nameChunk = titleMatch[1];
      const chunkStart = titleMatch.index + titleMatch[0].lastIndexOf(nameChunk);
      addSpan(chunkStart, chunkStart + nameChunk.length);
    }

    // 3. Mid-sentence capitalized proper nouns when source is not German
    // (In German all common nouns are capitalized, so we skip general capitalization there.)
    if (sourceLanguage !== "de") {
      const capWordRegex = /\b([A-Z][a-z\u00C0-\u017F'-]{1,})\b/g;
      let capMatch;
      while ((capMatch = capWordRegex.exec(text)) !== null) {
        const word = capMatch[1];
        const idx = capMatch.index;
        const prefix = text.slice(0, idx);
        const isSentenceStart =
          idx === 0 || /(?:^|[.!?]\s+|\n\s*)$/.test(prefix);

        if (isSentenceStart) {
          continue;
        }
        if (TRANSLATABLE_PROPER_NOUNS.has(word.toLowerCase())) {
          continue;
        }
        addSpan(idx, idx + word.length);
      }
    }

    spans.sort((a, b) => a.start - b.start);
    return spans;
  }

  // Replace protected terms with unique alphanumeric tokens untouched by MyMemory MT
  function protectTerms(text, sourceLanguage) {
    const spans = findProtectedSpans(text, sourceLanguage);
    if (spans.length === 0) {
      return { maskedText: text, placeholders: [] };
    }

    const placeholders = [];
    let maskedText = "";
    let cursor = 0;
    let tokenCounter = 0;

    for (const span of spans) {
      maskedText += text.slice(cursor, span.start);

      let token = `ZXQP${tokenCounter}`;
      while (text.includes(token)) {
        tokenCounter += 1;
        token = `ZXQP${tokenCounter}`;
      }
      tokenCounter += 1;

      maskedText += token;
      placeholders.push({ token, original: span.original });
      cursor = span.end;
    }

    maskedText += text.slice(cursor);
    return { maskedText, placeholders };
  }

  function preservesAllPlaceholders(candidateText, placeholders) {
    return placeholders.every((item) => candidateText.includes(item.token));
  }

  function restoreProtectedTerms(translatedText, placeholders) {
    let restored = translatedText;
    for (const item of placeholders) {
      restored = restored.split(item.token).join(item.original);
    }
    return restored;
  }

  // Select the best valid translation using matches[] metadata first, then responseData
  function selectBestTranslation(data, maskedText, placeholders) {
    const normalizedSource = normalizeForComparison(maskedText);
    const sourceNumbers = extractNumbers(maskedText);
    const candidates = [];
    const seenMetadataByText = new Map();

    if (Array.isArray(data.matches)) {
      for (const item of data.matches) {
        if (!item || typeof item.translation !== "string") {
          continue;
        }
        const decoded = decodeHTML(item.translation).trim();
        const segment =
          typeof item.segment === "string" ? decodeHTML(item.segment).trim() : "";
        const parsedQuality = Number.parseInt(item.quality, 10);
        const quality = Number.isNaN(parsedQuality) ? 0 : parsedQuality;
        const match = Number(item.match) || 0;
        const createdBy = String(item["created-by"] || "");

        const entry = { text: decoded, segment, quality, match, createdBy };
        candidates.push(entry);

        const key = decoded.toLowerCase();
        if (!seenMetadataByText.has(key)) {
          seenMetadataByText.set(key, entry);
        }
      }
    }

    if (data.responseData && typeof data.responseData.translatedText === "string") {
      const decodedResponse = decodeHTML(data.responseData.translatedText).trim();
      const matchedMeta = seenMetadataByText.get(decodedResponse.toLowerCase());
      if (!matchedMeta) {
        candidates.push({
          text: decodedResponse,
          segment: maskedText,
          quality: 70,
          match: Number(data.responseData.match) || 0,
          createdBy: "responseData"
        });
      }
    }

    let sawUntranslated = false;
    let sawDroppedPlaceholder = false;
    const validCandidates = [];

    for (const candidate of candidates) {
      if (!candidate.text || isWarningOrPlaceholder(candidate.text)) {
        continue;
      }

      if (!preservesAllPlaceholders(candidate.text, placeholders)) {
        sawDroppedPlaceholder = true;
        continue;
      }

      if (normalizeForComparison(candidate.text) === normalizedSource) {
        sawUntranslated = true;
        continue;
      }

      const exactSegment =
        candidate.segment !== "" &&
        normalizeForComparison(candidate.segment) === normalizedSource;

      validCandidates.push({
        ...candidate,
        exactSegment,
        preservesNumbers: preservesAllNumbers(sourceNumbers, candidate.text)
      });
    }

    if (validCandidates.length === 0) {
      if (sawDroppedPlaceholder) {
        throw new Error(
          "Translation failed because a protected name or term could not be preserved accurately."
        );
      }
      if (sawUntranslated) {
        throw new Error(
          "The translation service returned the original text unchanged. Please try a fuller phrase or rephrase your input."
        );
      }
      throw new Error(
        "The translation service returned an empty or invalid translation. Please try again."
      );
    }

    function getTrustRank(createdBy) {
      if (createdBy === "MT!") {
        return 3;
      }
      if (createdBy === "MateCat") {
        return 2;
      }
      if (createdBy === "Public_Corpora") {
        return 0;
      }
      return 1;
    }

    // Rank machine translation ("MT!"), exact-segment matches, number preservation,
    // and vetted sources ahead of unvetted Public_Corpora zero-quality entries.
    validCandidates.sort((a, b) => {
      const aIsMT = a.createdBy === "MT!" ? 1 : 0;
      const bIsMT = b.createdBy === "MT!" ? 1 : 0;
      if (bIsMT !== aIsMT) {
        return bIsMT - aIsMT;
      }

      const aUnvetted = a.createdBy === "Public_Corpora" && a.quality === 0 ? 1 : 0;
      const bUnvetted = b.createdBy === "Public_Corpora" && b.quality === 0 ? 1 : 0;
      if (aUnvetted !== bUnvetted) {
        return aUnvetted - bUnvetted;
      }

      if (b.exactSegment !== a.exactSegment) {
        return b.exactSegment ? 1 : -1;
      }

      if (b.preservesNumbers !== a.preservesNumbers) {
        return b.preservesNumbers ? 1 : -1;
      }

      const aStrong = a.match >= 0.85 ? 1 : 0;
      const bStrong = b.match >= 0.85 ? 1 : 0;
      if (bStrong !== aStrong) {
        return bStrong - aStrong;
      }

      const trustDiff = getTrustRank(b.createdBy) - getTrustRank(a.createdBy);
      if (trustDiff !== 0) {
        return trustDiff;
      }

      if (b.match !== a.match) {
        return b.match - a.match;
      }
      return b.quality - a.quality;
    });

    return validCandidates[0].text;
  }

  function updateCharCounter() {
    const length = sourceText.value.length;
    charCount.textContent = `${length} / ${MAX_CHARS}`;
    charCount.classList.remove("near-limit", "at-limit");

    if (length >= MAX_CHARS) {
      charCount.classList.add("at-limit");
    } else if (length >= MAX_CHARS * 0.85) {
      charCount.classList.add("near-limit");
    }
  }

  function showError(message) {
    errorText.textContent = message;
    errorMessage.classList.remove("hidden");
  }

  function hideError() {
    errorMessage.classList.add("hidden");
    errorText.textContent = "";
  }

  function resetCopyFeedback() {
    if (copyFeedbackTimer) {
      clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = null;
    }
    copyStatus.textContent = "";
    copyBtnText.textContent = "Copy";
  }

  function setLoading(isLoading) {
    translateBtn.disabled = isLoading;
    loadingIndicator.classList.toggle("hidden", !isLoading);

    translateBtn.querySelector("span").textContent = isLoading
      ? "Translating..."
      : "Translate";
  }

  function updateLanguageLabels() {
    sourceLabel.textContent = `${languages[sourceLang.value]} Text`;
    targetLabel.textContent = `${languages[targetLang.value]} Translation`;
  }

  // Translate text via Flask backend (/api/translate) with protected-word placeholders
  async function translateText() {
    const text = sourceText.value.trim();
    const source = sourceLang.value;
    const target = targetLang.value;

    hideError();
    resetCopyFeedback();

    if (!text) {
      showError("Please enter some text to translate.");
      sourceText.focus();
      return;
    }

    if (!languages[source] || !languages[target]) {
      showError("Please select valid languages.");
      return;
    }

    if (source === target) {
      showError("Please select two different languages.");
      targetLang.focus();
      return;
    }

    if (text.length > MAX_CHARS) {
      showError(`Please enter text within ${MAX_CHARS} characters.`);
      return;
    }

    if (activeController) {
      activeController.abort();
    }
    const controller = new AbortController();
    activeController = controller;

    setLoading(true);
    targetText.value = "";
    copyBtn.disabled = true;

    try {
      const { maskedText, placeholders } = protectTerms(text, source);

      const response = await fetch(TRANSLATE_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: maskedText,
          source,
          target
        }),
        signal: controller.signal
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const serverError =
          data && typeof data.error === "string"
            ? data.error
            : `Translation server error (${response.status}). Please try again.`;
        throw new Error(serverError);
      }

      if (!data) {
        throw new Error("Received an invalid response from the translation server.");
      }

      if (data.quotaFinished) {
        throw new Error(
          "Daily free translation quota reached. Please try again later."
        );
      }

      if (Number(data.responseStatus) !== 200) {
        throw new Error(
          data.responseDetails || "Translation could not be completed."
        );
      }

      const maskedTranslation = selectBestTranslation(
        data,
        maskedText,
        placeholders
      );
      const finalTranslation = restoreProtectedTerms(
        maskedTranslation,
        placeholders
      ).trim();

      if (!finalTranslation) {
        throw new Error("Received an empty translation. Please try again.");
      }

      targetText.value = finalTranslation;
      copyBtn.disabled = false;
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      console.error("Translation Error:", error);
      targetText.value = "";
      copyBtn.disabled = true;

      if (error instanceof TypeError) {
        showError(
          "Network error. Make sure the Flask server is running and check your internet connection."
        );
      } else {
        showError(error.message || "Something went wrong while translating.");
      }
    } finally {
      if (activeController === controller) {
        setLoading(false);
        activeController = null;
      }
    }
  }

  // Event listeners
  sourceText.addEventListener("input", () => {
    updateCharCounter();
    hideError();
  });

  translateBtn.addEventListener("click", translateText);

  // Keyboard shortcut: Ctrl + Enter (or Cmd + Enter on macOS)
  sourceText.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      translateText();
    }
  });

  // Swap source and target languages
  swapBtn.addEventListener("click", () => {
    if (activeController) {
      activeController.abort();
      activeController = null;
      setLoading(false);
    }

    const previousSource = sourceLang.value;
    sourceLang.value = targetLang.value;
    targetLang.value = previousSource;

    const previousText = sourceText.value;
    sourceText.value = targetText.value.slice(0, MAX_CHARS);
    targetText.value = previousText;

    updateLanguageLabels();
    updateCharCounter();
    copyBtn.disabled = !targetText.value.trim();

    hideError();
    resetCopyFeedback();
  });

  // Clear all text
  clearBtn.addEventListener("click", () => {
    if (activeController) {
      activeController.abort();
      activeController = null;
      setLoading(false);
    }

    sourceText.value = "";
    targetText.value = "";

    updateCharCounter();
    copyBtn.disabled = true;

    hideError();
    resetCopyFeedback();
    sourceText.focus();
  });

  // Copy translated text (with fallback for non-secure contexts)
  copyBtn.addEventListener("click", async () => {
    const translatedText = targetText.value;
    if (!translatedText.trim()) {
      return;
    }

    try {
      let copiedWithClipboardApi = false;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(translatedText);
          copiedWithClipboardApi = true;
        } catch {
          copiedWithClipboardApi = false;
        }
      }

      if (!copiedWithClipboardApi) {
        targetText.select();
        targetText.setSelectionRange(0, translatedText.length);
        const copied = document.execCommand("copy");
        window.getSelection()?.removeAllRanges();
        if (!copied) {
          throw new Error("Copy command failed.");
        }
      }

      resetCopyFeedback();
      copyStatus.textContent = "Copied successfully!";
      copyBtnText.textContent = "Copied";

      copyFeedbackTimer = setTimeout(() => {
        copyStatus.textContent = "";
        copyBtnText.textContent = "Copy";
      }, 2000);
    } catch (error) {
      console.error("Copy Error:", error);
      showError("Unable to copy text. Please copy it manually.");
    }
  });

  sourceLang.addEventListener("change", () => {
    updateLanguageLabels();
    hideError();
  });

  targetLang.addEventListener("change", () => {
    updateLanguageLabels();
    hideError();
  });

  // Initial setup
  updateLanguageLabels();
  updateCharCounter();
  copyBtn.disabled = true;
})();
