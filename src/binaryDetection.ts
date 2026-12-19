export function looksLikeBinaryText(text: string): boolean {
  if (text.length === 0) {
    return false;
  }

  let suspiciousControls = 0;
  let replacementCharacters = 0;
  let characters = 0;

  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    characters += 1;

    if (codePoint === 0) {
      return true;
    }

    if (codePoint === 0xfffd) {
      replacementCharacters += 1;
      continue;
    }

    const isAllowedWhitespace = codePoint === 9 || codePoint === 10 || codePoint === 13;
    const isControl =
      (codePoint < 0x20 && !isAllowedWhitespace) || (codePoint >= 0x7f && codePoint <= 0x9f);
    if (isControl) {
      suspiciousControls += 1;
    }
  }

  if (replacementCharacters >= 4 && replacementCharacters / characters >= 0.02) {
    return true;
  }

  return characters >= 32 && suspiciousControls / characters >= 0.1;
}
