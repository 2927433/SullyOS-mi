import { describe, expect, it } from 'vitest';
import { renderCharacterAgreements, renderCharacterScheduleAgreements } from './agreementContext';
import type { Agreement } from '../types';

const base = (patch: Partial<Agreement> = {}): Agreement => ({
  id: 'agreement-1', charId: 'char-a', title: '准备展览', kind: 'schedule',
  date: '2026-07-26', plannedTime: '19:00', progress: 0, status: 'active',
  checkins: [], createdAt: 1, updatedAt: 1, ...patch,
});

describe('agreement schedule linkage', () => {
  it('renders only current character active daily agreements for the schedule summary', () => {
    const text = renderCharacterScheduleAgreements([
      base(),
      base({ id: 'future', title: '未来安排', date: '2026-07-27' }),
      base({ id: 'other', charId: 'char-b', title: '其他角色' }),
      base({ id: 'done', title: '已完成', status: 'completed' }),
      base({ id: 'plan', title: '长期目标', kind: 'plan' }),
    ], 'char-a', new Date('2026-07-26T10:00:00'));
    expect(text).toContain('准备展览（19:00）');
    expect(text).not.toContain('未来安排');
    expect(text).not.toContain('其他角色');
    expect(text).not.toContain('已完成');
    expect(text).not.toContain('长期目标');
  });

  it('keeps the character plan guide and long-term plan in core context while avoiding duplicate daily items', () => {
    const text = renderCharacterAgreements([
      base(),
      base({ id: 'plan', title: '完成作品集', kind: 'plan', date: undefined, plannedTime: undefined }),
    ], 'char-a', new Date('2026-07-26T10:00:00'), { includeSchedules: false });
    expect(text).toContain('生活与计划');
    expect(text).toContain('完成作品集');
    expect(text).not.toContain('准备展览');
  });
});
