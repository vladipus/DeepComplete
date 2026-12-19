const compiledPatterns = new Map<string, RegExp>();

export function isPathExcluded(filePath: string, patterns: readonly string[]): boolean {
  const normalizedPath = normalizePath(filePath);

  return patterns.some((pattern) => {
    if (pattern.trim().length === 0) {
      return false;
    }

    try {
      return getCompiledPattern(pattern).test(normalizedPath);
    } catch {
      return false;
    }
  });
}

function getCompiledPattern(pattern: string): RegExp {
  const cached = compiledPatterns.get(pattern);
  if (cached) {
    return cached;
  }

  const compiled = globToRegExp(pattern);
  if (compiledPatterns.size >= 1024) {
    compiledPatterns.clear();
  }
  compiledPatterns.set(pattern, compiled);
  return compiled;
}

export function globToRegExp(glob: string): RegExp {
  const sources = expandGlobBraces(normalizePath(glob)).map((pattern) => globPatternToSource(pattern));
  return new RegExp(`^(?:${sources.join("|")})$`, "i");
}

function globPatternToSource(pattern: string): string {
  let source = "";

  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];

    if (character === "*") {
      if (pattern[index + 1] === "*") {
        while (pattern[index + 1] === "*") {
          index += 1;
        }

        if (pattern[index + 1] === "/") {
          index += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }

    if (character === "?") {
      source += "[^/]";
      continue;
    }

    if (character === "[") {
      const closingBracket = pattern.indexOf("]", index + 1);
      if (closingBracket === -1) {
        source += "\\[";
        continue;
      }

      let contents = pattern.slice(index + 1, closingBracket);
      if (contents.startsWith("!")) {
        contents = `^${contents.slice(1)}`;
      } else if (contents.startsWith("^")) {
        contents = `\\${contents}`;
      }

      contents = contents.replace(/\\/g, "\\\\").replace(/\[/g, "\\[");
      source += `[${contents}]`;
      index = closingBracket;
      continue;
    }

    source += escapeRegExpCharacter(character);
  }

  return source;
}

function expandGlobBraces(pattern: string): string[] {
  const openBrace = pattern.indexOf("{");
  if (openBrace === -1) {
    return [pattern];
  }

  const closeBrace = pattern.indexOf("}", openBrace + 1);
  if (closeBrace === -1) {
    return [pattern];
  }

  const body = pattern.slice(openBrace + 1, closeBrace);
  if (body.length === 0 || body.includes("{")) {
    return [pattern];
  }

  const prefix = pattern.slice(0, openBrace);
  const suffix = pattern.slice(closeBrace + 1);
  return body.split(",").flatMap((alternative) => expandGlobBraces(`${prefix}${alternative}${suffix}`));
}

function normalizePath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");
}

function escapeRegExpCharacter(character: string): string {
  return /[\\^$.*+?()[\]{}|]/.test(character) ? `\\${character}` : character;
}
