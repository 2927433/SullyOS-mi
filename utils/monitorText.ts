/** Shared monitor text sanitizer for generated data, persisted replay, and chat rendering. */
export const cleanMonitorText = (value: unknown): string => {
  const source = String(value ?? '');
  const slash = String.fromCharCode(92);
  let output = '';
  for (let index = 0; index < source.length;) {
    if (source[index] === slash) {
      let cursor = index;
      while (source[cursor] === slash) cursor += 1;
      if (source[cursor] === 'n' || source[cursor] === 'r') {
        output += ' ';
        index = cursor + 1;
        continue;
      }
    }
    output += source[index];
    index += 1;
  }
  return output.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
};
