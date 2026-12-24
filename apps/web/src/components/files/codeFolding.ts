export interface FoldRegion {
  /** 1-based line number of the block header that stays visible. */
  readonly startLine: number;
  /** 1-based inclusive last line hidden when this region is folded. */
  readonly endLine: number;
  /** 1-based nesting depth (1 = top-level block, 2 = nested inside level 1, etc.). */
  readonly level: number;
}

const CLOSING_DELIMITER_PATTERN = /^\s*[}\])]/;

function measureIndent(line: string): number {
  let indent = 0;
  for (let index = 0; index < line.length; index += 1) {
    const code = line.charCodeAt(index);
    if (code === 32) indent += 1;
    else if (code === 9) indent += 2;
    else break;
  }
  return indent;
}

/**
 * Computes foldable block regions from indentation and closing delimiters.
 * Works across brace languages (TS/JS/CSS/JSON/Rust/Go) and indent languages (Python/YAML).
 */
export function computeFoldRegions(contents: string): FoldRegion[] {
  if (!contents) return [];
  const lines = contents.split(/\r\n|\r|\n/);
  const lineCount = lines.length;
  const indents = new Int32Array(lineCount);
  const isBlank = new Uint8Array(lineCount);

  for (let index = 0; index < lineCount; index += 1) {
    const line = lines[index] ?? "";
    if (line.trim().length === 0) {
      isBlank[index] = 1;
      indents[index] = -1;
    } else {
      indents[index] = measureIndent(line);
    }
  }

  const rawRegions: Array<{ startLine: number; endLine: number }> = [];

  for (let index = 0; index < lineCount - 1; index += 1) {
    if (isBlank[index] === 1) continue;
    const baseIndent = indents[index]!;

    // Find next non-blank line.
    let nextIndex = index + 1;
    while (nextIndex < lineCount && isBlank[nextIndex] === 1) {
      nextIndex += 1;
    }
    if (nextIndex >= lineCount) break;
    if (indents[nextIndex]! <= baseIndent) continue;

    // Scan until indentation returns to <= baseIndent.
    let lastContentIndex = nextIndex;
    let scanIndex = nextIndex + 1;
    let closingDelimiterIndex = -1;

    while (scanIndex < lineCount) {
      if (isBlank[scanIndex] === 1) {
        scanIndex += 1;
        continue;
      }
      const scanIndent = indents[scanIndex]!;
      if (scanIndent > baseIndent) {
        lastContentIndex = scanIndex;
        scanIndex += 1;
        continue;
      }
      if (scanIndent === baseIndent && CLOSING_DELIMITER_PATTERN.test(lines[scanIndex] ?? "")) {
        closingDelimiterIndex = scanIndex;
      }
      break;
    }

    const endIndex = closingDelimiterIndex !== -1 ? closingDelimiterIndex : lastContentIndex;
    if (endIndex > index) {
      rawRegions.push({
        startLine: index + 1,
        endLine: endIndex + 1,
      });
    }
  }

  // Assign 1-based nesting depth using an active-ancestors stack.
  const stack: Array<{ startLine: number; endLine: number }> = [];
  const regions: FoldRegion[] = [];
  for (const region of rawRegions) {
    while (stack.length > 0 && stack.at(-1)!.endLine < region.startLine) {
      stack.pop();
    }
    const level = stack.length + 1;
    regions.push({
      startLine: region.startLine,
      endLine: region.endLine,
      level,
    });
    stack.push(region);
  }

  return regions;
}
