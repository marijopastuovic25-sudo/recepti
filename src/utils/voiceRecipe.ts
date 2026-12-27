import { polishCroatianRecipeText } from './ocrAndFiles';

const CONNECTORS_BEFORE_QTY = new Set([
  'ili',
  'oko',
  'do',
  'od',
  'po',
  'za',
  'na',
  'u',
  's',
  'sa',
  'plus',
  'još',
  'jos',
  'cca',
  'otprilike',
  'barem',
  'najviše',
  'najvise',
  'odnosno',
]);

const QTY_WORD_RE =
  /^(?:\d+(?:[.,/]\d+)?|pola|prstohvat|malo)$/i;

const HR_UNITS: Record<string, number> = {
  nula: 0,
  jedan: 1,
  jedna: 1,
  jedno: 1,
  dva: 2,
  dvije: 2,
  tri: 3,
  četiri: 4,
  cetiri: 4,
  pet: 5,
  šest: 6,
  sest: 6,
  sedam: 7,
  osam: 8,
  devet: 9,
};

const HR_TEENS: Record<string, number> = {
  deset: 10,
  jedanaest: 11,
  dvanaest: 12,
  trinaest: 13,
  četrnaest: 14,
  cetrnaest: 14,
  petnaest: 15,
  šesnaest: 16,
  sesnaest: 16,
  sedamnaest: 17,
  osamnaest: 18,
  devetnaest: 19,
};

const HR_TENS: Record<string, number> = {
  dvadeset: 20,
  trideset: 30,
  četrdeset: 40,
  cetrdeset: 40,
  pedeset: 50,
  šezdeset: 60,
  sezdeset: 60,
  sedamdeset: 70,
  osamdeset: 80,
  devedeset: 90,
};

const HR_HUNDREDS: Record<string, number> = {
  sto: 100,
  stotinu: 100,
  dvjesto: 200,
  dvjesta: 200,
  tristo: 300,
  trista: 300,
  četiristo: 400,
  cetiristo: 400,
  petsto: 500,
  šeststo: 600,
  seststo: 600,
  sedamsto: 700,
  osamsto: 800,
  devetsto: 900,
};

const HR_THOUSANDS: Record<string, number> = {
  tisuću: 1000,
  tisucu: 1000,
  tisuća: 1000,
  tisuca: 1000,
};

/**
 * Converts Croatian spoken numbers (e.g. "šezdeset šest", "šezdeset i šest")
 * and ASR-split digits (e.g. "60 6", "100 20 5") into clean digits ("66", "125").
 */
export function convertCroatianSpokenNumbersToDigits(input: string): string {
  if (!input) return input;

  // Pre-normalize multi-word hundreds like "pet sto", "5 sto", "pet stotina", "dvije stotine"
  const preNormalized = input.replace(
    /\b(dva|dvije|tri|četiri|cetiri|pet|šest|sest|sedam|osam|devet|[2-9])\s+(?:sto|stotina|stotine)\b/gi,
    (_m, qty: string) => {
      const qLower = qty.toLowerCase();
      const map: Record<string, number> = {
        dva: 2,
        dvije: 2,
        tri: 3,
        četiri: 4,
        cetiri: 4,
        pet: 5,
        šest: 6,
        sest: 6,
        sedam: 7,
        osam: 8,
        devet: 9,
      };
      const digit = map[qLower] ?? Number(qLower);
      return String(digit * 100);
    }
  );

  // Step 1: Convert Croatian number words to standalone digit tokens
  const tokens = preNormalized.split(/(\s+)/);
  type NumRole = 'thousand' | 'hundred' | 'ten' | 'teen' | 'unit' | 'none';
  const getWordRole = (w: string): { role: NumRole; val: number } => {
    const clean = w.toLowerCase();
    if (clean in HR_THOUSANDS) return { role: 'thousand', val: HR_THOUSANDS[clean] };
    if (clean in HR_HUNDREDS) return { role: 'hundred', val: HR_HUNDREDS[clean] };
    if (clean in HR_TENS) return { role: 'ten', val: HR_TENS[clean] };
    if (clean in HR_TEENS) return { role: 'teen', val: HR_TEENS[clean] };
    if (clean in HR_UNITS) return { role: 'unit', val: HR_UNITS[clean] };
    return { role: 'none', val: 0 };
  };

  const outTokens: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^\s+$/.test(tok)) {
      outTokens.push(tok);
      i++;
      continue;
    }

    const first = getWordRole(tok);
    if (first.role === 'none') {
      outTokens.push(tok);
      i++;
      continue;
    }

    // Greedily combine descending number roles: thousand -> hundred -> ten/teen -> unit
    let total = first.val;
    let lastRole: NumRole = first.role;
    let endIdx = i;

    let j = i + 1;
    while (j < tokens.length) {
      // Must be horizontal space (not newline)
      if (!/^[ \t]+$/.test(tokens[j])) break;
      let nextWordIdx = j + 1;
      if (nextWordIdx >= tokens.length) break;

      // Optional "i" connector inside compound number (e.g. "šezdeset i šest", "sto i dvadeset")
      if (
        tokens[nextWordIdx].toLowerCase() === 'i' &&
        nextWordIdx + 2 < tokens.length &&
        /^[ \t]+$/.test(tokens[nextWordIdx + 1])
      ) {
        const afterI = getWordRole(tokens[nextWordIdx + 2]);
        if (afterI.role !== 'none') {
          nextWordIdx += 2;
        } else {
          break;
        }
      }

      const next = getWordRole(tokens[nextWordIdx]);
      if (next.role === 'none') break;

      const canCombine =
        (lastRole === 'thousand' && (next.role === 'hundred' || next.role === 'ten' || next.role === 'teen' || next.role === 'unit')) ||
        (lastRole === 'hundred' && (next.role === 'ten' || next.role === 'teen' || next.role === 'unit')) ||
        (lastRole === 'ten' && next.role === 'unit');

      if (!canCombine) break;

      total += next.val;
      lastRole = next.role;
      endIdx = nextWordIdx;
      j = nextWordIdx + 1;
    }

    outTokens.push(String(total));
    i = endIdx + 1;
  }

  let result = outTokens.join('');

  // Step 2: Merge ASR-split digits like "60 6" -> "66", "60 i 6" -> "66", "100 20 5" -> "125"
  result = result.replace(
    /\b([1-9]00)[ \t]+(?:i[ \t]+)?([2-9]0)(?:[ \t]+(?:i[ \t]+)?([1-9]))?\b/gi,
    (_m, h: string, t: string, u?: string) => String(Number(h) + Number(t) + (u ? Number(u) : 0))
  );
  result = result.replace(
    /\b([1-9]00)[ \t]+(?:i[ \t]+)?(1[0-9]|[1-9])\b/gi,
    (_m, h: string, rem: string) => String(Number(h) + Number(rem))
  );
  result = result.replace(
    /\b([2-9]0)[ \t]+(?:i[ \t]+)?([1-9])\b/gi,
    (_m, t: string, u: string) => String(Number(t) + Number(u))
  );

  return result;
}

export function capitalizeFirst(str: string): string {
  const trimmed = str.trim();
  if (!trimmed) return '';
  return trimmed[0].toLocaleUpperCase('hr-HR') + trimmed.slice(1);
}

function shortenCulinaryUnits(text: string): string {
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:grama|gram)(?=$|[^\p{L}])/giu, '$1 g')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:dekagrama|deka)(?=$|[^\p{L}])/giu, '$1 dag')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:kilograma|kilogram|kila|kile)(?=$|[^\p{L}])/giu, '$1 kg')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:mililitara|mililitra)(?=$|[^\p{L}])/giu, '$1 ml')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:decilitara|decilitra|deci)(?=$|[^\p{L}])/giu, '$1 dl')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:litara|litre|litra)(?=$|[^\p{L}])/giu, '$1 l')
    .replace(/(\d+)\s*stupnjeva(?:\s+celzijusa|\s+celzija)?(?=$|[^\p{L}])/giu, '$1 °C');
}

export function formatSpokenChunkForBody(rawChunk: string): string {
  let out = rawChunk
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ');

  // Spoken Croatian layout / punctuation commands
  out = out.replace(/(?:^|[\s,])novi\s+odlomak(?=$|[\s,.!?])/gi, '\n\n');
  out = out.replace(/(?:^|[\s,])(?:novi\s+redak|novi\s+red|sljedeći\s+red|sljedeci\s+red)(?=$|[\s,.!?])/gi, '\n');
  out = out.replace(/(?:^|\s)dvotočka(?=$|[\s,.!?])/gi, ': ');
  out = out.replace(/(?:^|\s)dvotocka(?=$|[\s,.!?])/gi, ': ');
  out = out.replace(/(?:^|\s)točka(?=$|[\s,.!?])/gi, '. ');
  out = out.replace(/(?:^|\s)tocka(?=$|[\s,.!?])/gi, '. ');
  out = out.replace(/(?:^|\s)zarez(?=$|[\s,.!?])/gi, ', ');

  // Spoken Croatian culinary units after numbers
  out = shortenCulinaryUnits(out);

  out = out
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*([,.:;])[ \t]*/g, '$1 ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return polishCroatianRecipeText(out);
}

export function cleanSpokenTitle(rawTitle: string): string {
  const cleaned = formatSpokenChunkForBody(rawTitle)
    .replace(/^naslov(?:\s+recepta)?[:\s]+/i, '')
    .replace(/^recept(?:\s+za)?[:\s]+/i, '')
    .replace(/[\s.,;:!?-]+$/g, '')
    .trim();
  return capitalizeFirst(cleaned);
}

function splitUnpunctuatedIngredients(chunk: string): string[] {
  const words = chunk.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return chunk.trim() ? [chunk.trim()] : [];

  const items: string[] = [];
  let current: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const cleanWord = word.replace(/^[,.:;•-]+|[,.:;•-]+$/g, '');
    const prevClean =
      current.length > 0
        ? current[current.length - 1].replace(/^[,.:;•-]+|[,.:;•-]+$/g, '').toLowerCase()
        : '';

    const isQtyStart = QTY_WORD_RE.test(cleanWord);
    const shouldSplit =
      current.length >= 2 &&
      isQtyStart &&
      !CONNECTORS_BEFORE_QTY.has(prevClean) &&
      !QTY_WORD_RE.test(prevClean);

    if (shouldSplit) {
      if (prevClean === 'i') {
        current.pop();
      }
      if (current.length) {
        items.push(current.join(' ').trim());
      }
      current = [word];
    } else {
      current.push(word);
    }
  }

  if (current.length) {
    items.push(current.join(' ').trim());
  }

  return items;
}

function formatIngredientsList(rawIngredients: string): string[] {
  const numericIngredients = shortenCulinaryUnits(
    convertCroatianSpokenNumbersToDigits(rawIngredients)
  );
  const initialChunks = numericIngredients
    .split(/[\n,;]+/)
    .map((part) => part.replace(/^[-•*·]+\s*/, '').trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const chunk of initialChunks) {
    const subItems = splitUnpunctuatedIngredients(chunk);
    for (const item of subItems) {
      const cleaned = item.replace(/^[-•*·]+\s*/, '').replace(/[.,;]+$/, '').trim();
      if (cleaned) {
        lines.push(`- ${cleaned}`);
      }
    }
  }
  return lines;
}

/**
 * Formats ingredients in an existing recipe text so each ingredient is on its own line
 * starting with "- ", and spoken numbers (e.g. "60 6", "šezdeset šest") are converted to digits ("66").
 */
export function formatRecipeIngredientsWithDashes(rawText: string): string {
  const normalized = formatSpokenChunkForBody(rawText);
  if (!normalized) return '';

  const ingredientsRe = /(?:^|\n)\s*(?:potrebni\s+)?sastojci\b[:\s]*/i;
  const prepRe = /(?:^|\n)\s*(?:način\s+pripreme|nacin\s+pripreme|postupak(?:\s+pripreme)?|priprema)\b[:\s]*/i;

  const ingMatch = ingredientsRe.exec(normalized);
  const prepMatch = prepRe.exec(normalized);

  if (ingMatch) {
    const beforeIng = normalized.slice(0, ingMatch.index).trim();
    const ingStart = ingMatch.index + ingMatch[0].length;
    const ingEnd = prepMatch && prepMatch.index > ingMatch.index ? prepMatch.index : normalized.length;
    const ingChunk = normalized.slice(ingStart, ingEnd);
    const bulletLines = formatIngredientsList(ingChunk);

    const parts: string[] = [];
    if (beforeIng) parts.push(beforeIng);
    if (bulletLines.length) {
      parts.push(`Sastojci:\n${bulletLines.join('\n')}`);
    }
    if (prepMatch && prepMatch.index > ingMatch.index) {
      const prepChunk = normalized.slice(prepMatch.index + prepMatch[0].length).trim();
      if (prepChunk) {
        parts.push(`Priprema:\n${prepChunk}`);
      }
    }
    return parts.join('\n\n').trim();
  }

  // No explicit "Sastojci:" header: treat lines/items as ingredients
  const bulletLines = formatIngredientsList(normalized);
  if (!bulletLines.length) return normalized;
  return `Sastojci:\n${bulletLines.join('\n')}`;
}

function formatPreparationText(rawPrep: string): string {
  const lines = rawPrep
    .split('\n')
    .map((line) => line.replace(/^[\s:,-]+/, '').trim())
    .filter(Boolean)
    .map((line) => {
      const capped = capitalizeFirst(line);
      return /[.!?]$/.test(capped) ? capped : `${capped}.`;
    });

  return lines.join('\n');
}

/**
 * Converts a continuous Croatian spoken transcript into a structured digital recipe
 * with Title, bulleted Sastojci, and Priprema.
 * When overwriteTitle is false, an already-set existingTitle is preserved.
 */
export function structureSpokenCroatianRecipe(
  rawSpeech: string,
  existingTitle = '',
  overwriteTitle = false
): { title: string; text: string } {
  const normalized = formatSpokenChunkForBody(rawSpeech);
  if (!normalized) {
    return { title: existingTitle.trim(), text: '' };
  }

  const ingredientsRe = /(?:^|[\s.,;:!?])(?:potrebni\s+)?sastojci\b[:\s]*/i;
  const prepRe = /(?:^|[\s.,;:!?])(?:način\s+pripreme|nacin\s+pripreme|postupak(?:\s+pripreme)?|priprema)\b[:\s]*/i;

  const ingMatch = ingredientsRe.exec(normalized);
  const prepMatch = prepRe.exec(normalized);

  const keepExistingTitle = existingTitle.trim() && !overwriteTitle;

  // Case A: User spoke "sastojci" and/or "priprema"
  if (ingMatch || prepMatch) {
    const ingIndex = ingMatch ? ingMatch.index : -1;
    const ingEnd = ingMatch ? ingMatch.index + ingMatch[0].length : -1;
    const prepIndex = prepMatch ? prepMatch.index : -1;
    const prepEnd = prepMatch ? prepMatch.index + prepMatch[0].length : -1;

    let titleCandidate = '';
    let ingChunk = '';
    let prepChunk = '';

    if (ingMatch && prepMatch) {
      if (ingIndex < prepIndex) {
        titleCandidate = normalized.slice(0, ingIndex);
        ingChunk = normalized.slice(ingEnd, prepIndex);
        prepChunk = normalized.slice(prepEnd);
      } else {
        titleCandidate = normalized.slice(0, prepIndex);
        prepChunk = normalized.slice(prepEnd, ingIndex);
        ingChunk = normalized.slice(ingEnd);
      }
    } else if (ingMatch) {
      titleCandidate = normalized.slice(0, ingIndex);
      ingChunk = normalized.slice(ingEnd);
    } else if (prepMatch) {
      titleCandidate = normalized.slice(0, prepIndex);
      prepChunk = normalized.slice(prepEnd);
    }

    const parsedTitle = cleanSpokenTitle(titleCandidate);
    const finalTitle = keepExistingTitle
      ? existingTitle.trim()
      : parsedTitle || existingTitle.trim() || 'Glasovni recept';
    const sections: string[] = [];

    const bulletLines = formatIngredientsList(ingChunk);
    if (bulletLines.length) {
      sections.push(`Sastojci:\n${bulletLines.join('\n')}`);
    } else if (ingMatch && !prepMatch) {
      sections.push('Sastojci:');
    }

    const formattedPrep = formatPreparationText(prepChunk);
    if (formattedPrep) {
      sections.push(`Priprema:\n${formattedPrep}`);
    }

    return {
      title: finalTitle,
      text: sections.join('\n\n').trim() + (ingMatch && !bulletLines.length && !formattedPrep ? '\n' : ''),
    };
  }

  // Case B: Free-form spoken text without explicit section keywords
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (!keepExistingTitle && !existingTitle.trim() && lines.length >= 2 && lines[0].length <= 75) {
    return {
      title: cleanSpokenTitle(lines[0]),
      text: formatPreparationText(lines.slice(1).join('\n')),
    };
  }

  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (!keepExistingTitle && !existingTitle.trim() && sentences.length >= 2 && sentences[0].length <= 75) {
    return {
      title: cleanSpokenTitle(sentences[0]),
      text: formatPreparationText(sentences.slice(1).join('\n')),
    };
  }

  return {
    title: existingTitle.trim() || 'Glasovni recept',
    text: formatPreparationText(normalized),
  };
}
