export interface FimContext {
  prefix: string;
  suffix: string;
}

export interface TextWindowSource {
  readonly length: number;
  slice(start: number, end: number): string;
}

export interface SelectedCompletionReplacement {
  startOffset: number;
  endOffset: number;
  text: string;
}

export function selectFimContext(
  documentText: TextWindowSource,
  cursorOffset: number,
  maxPrefixChars: number,
  maxSuffixChars: number,
  selectedCompletion?: SelectedCompletionReplacement,
): FimContext {
  if (cursorOffset < 0 || cursorOffset > documentText.length) {
    throw new Error("Cursor offset is outside the document text.");
  }

  const prefixLimit = normalizeLimit(maxPrefixChars);
  const suffixLimit = normalizeLimit(maxSuffixChars);

  if (selectedCompletion) {
    validateReplacement(documentText.length, selectedCompletion);

    const remainingPrefixBudget = Math.max(0, prefixLimit - selectedCompletion.text.length);
    const contextStart = Math.max(0, selectedCompletion.startOffset - remainingPrefixBudget);
    const prefixBeforeSelection =
      remainingPrefixBudget > 0
        ? documentText.slice(contextStart, selectedCompletion.startOffset)
        : "";
    const combinedPrefix = `${prefixBeforeSelection}${selectedCompletion.text}`;
    const prefix =
      prefixLimit === 0
        ? ""
        : combinedPrefix.length > prefixLimit
          ? combinedPrefix.slice(combinedPrefix.length - prefixLimit)
          : combinedPrefix;
    const suffixEnd = Math.min(documentText.length, selectedCompletion.endOffset + suffixLimit);

    return {
      prefix,
      suffix: documentText.slice(selectedCompletion.endOffset, suffixEnd),
    };
  }

  const prefixStart = Math.max(0, cursorOffset - prefixLimit);
  const suffixEnd = Math.min(documentText.length, cursorOffset + suffixLimit);

  return {
    prefix: documentText.slice(prefixStart, cursorOffset),
    suffix: documentText.slice(cursorOffset, suffixEnd),
  };
}

function normalizeLimit(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function validateReplacement(documentLength: number, replacement: SelectedCompletionReplacement): void {
  if (
    replacement.startOffset < 0 ||
    replacement.endOffset < replacement.startOffset ||
    replacement.endOffset > documentLength
  ) {
    throw new Error("Selected completion range is outside the document text.");
  }
}
