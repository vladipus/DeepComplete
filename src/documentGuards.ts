import * as vscode from "vscode";
import { looksLikeBinaryText } from "./binaryDetection";
import { TextWindowSource } from "./documentContext";
import { isPathExcluded } from "./pathExclusions";

const BINARY_SAMPLE_CHARS = 4096;

export function createDocumentTextSource(document: vscode.TextDocument): TextWindowSource {
  const lastLine = document.lineAt(document.lineCount - 1);

  return {
    length: document.offsetAt(lastLine.range.end),
    slice(start: number, end: number): string {
      return document.getText(new vscode.Range(document.positionAt(start), document.positionAt(end)));
    },
  };
}

export function isDocumentPathExcluded(
  document: vscode.TextDocument,
  excludedGlobs: readonly string[],
): boolean {
  if (excludedGlobs.length === 0) {
    return false;
  }

  return [vscode.workspace.asRelativePath(document.uri, false), document.uri.path].some((candidatePath) =>
    isPathExcluded(candidatePath, excludedGlobs),
  );
}

export function documentLooksBinary(document: vscode.TextDocument): boolean {
  const source = createDocumentTextSource(document);
  if (source.length === 0) {
    return false;
  }

  if (source.length <= BINARY_SAMPLE_CHARS) {
    return looksLikeBinaryText(source.slice(0, source.length));
  }

  const half = Math.floor(BINARY_SAMPLE_CHARS / 2);
  return (
    looksLikeBinaryText(source.slice(0, half)) ||
    looksLikeBinaryText(source.slice(source.length - half, source.length))
  );
}

export function isDocumentSensitive(
  document: vscode.TextDocument,
  excludedGlobs: readonly string[],
): boolean {
  return isDocumentPathExcluded(document, excludedGlobs) || documentLooksBinary(document);
}
