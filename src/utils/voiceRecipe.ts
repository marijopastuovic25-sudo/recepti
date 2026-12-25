import { polishCroatianRecipeText } from './ocrAndFiles';

const CONNECTORS_BEFORE_QTY = new Set([
  'i',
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
  /^(?:\d+(?:[.,/]\d+)?|pola|prstohvat|malo|jedan|jedna|jedno|dva|dvije|tri|četiri|cetiri|pet|šest|sest|sedam|osam|devet|deset)$/i;

export function capitalizeFirst(str: string): string {
  const trimmed = str.trim();
  if (!trimmed) return '';
  return trimmed[0].toLocaleUpperCase('hr-HR') + trimmed.slice(1);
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
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:grama|gram)(?=$|[^\p{L}])/giu, '$1 g');
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:dekagrama|deka)(?=$|[^\p{L}])/giu, '$1 dag');
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:kilograma|kilogram|kila|kile)(?=$|[^\p{L}])/giu, '$1 kg');
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:mililitara|mililitra)(?=$|[^\p{L}])/giu, '$1 ml');
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:decilitara|decilitra|deci)(?=$|[^\p{L}])/giu, '$1 dl');
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*(?:litara|litre|litra)(?=$|[^\p{L}])/giu, '$1 l');
  out = out.replace(/(\d+)\s*stupnjeva(?:\s+celzijusa|\s+celzija)?(?=$|[^\p{L}])/giu, '$1 °C');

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
      items.push(current.join(' ').trim());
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
  const initialChunks = rawIngredients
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
    }

    const formattedPrep = formatPreparationText(prepChunk);
    if (formattedPrep) {
      sections.push(`Priprema:\n${formattedPrep}`);
    }

    return {
      title: finalTitle,
      text: sections.join('\n\n').trim(),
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
