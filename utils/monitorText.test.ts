import { describe, expect, it } from 'vitest';
import { cleanMonitorText } from './monitorText';

describe('cleanMonitorText', () => {
  it.each(['\\n\\n', '\\\\n\\\\n', '正文\\n\\n结尾', '正文\\\\n\\\\n结尾'])('removes escaped line breaks from %j', value => {
    expect(cleanMonitorText(value)).not.toContain('\\n');
    expect(cleanMonitorText(value)).not.toContain('\\r');
  });
});
