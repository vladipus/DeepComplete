export function isPathExcluded(filePath: string, patterns: readonly string[]): boolean {
  const normalizedPath = normalizePath(filePath);

  return patterns.some((pattern) => {
    if (pattern.trim().length === 0) {
      return false;
    }

    try {
      return globToRegExp(pattern).test(normalizedPath);
    } catch {
      return false;
    }
  });
}

export function globToRegExp(glob: string): RegExp {
  const pattern = normalizePath(glob);
  let source = "^";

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

  return new RegExp(`${source}$`, "i");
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
