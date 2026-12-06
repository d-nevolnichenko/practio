import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TIME_ZONES, useSourceTimezones } from './use-source-timezones';

describe('TIME_ZONES', () => {
  it('lists UTC and the IANA zones, sorted', () => {
    expect(TIME_ZONES).toContain('UTC');
    expect(TIME_ZONES).toContain('Europe/Warsaw');
    expect(TIME_ZONES).toEqual([...TIME_ZONES].sort());
  });

  it('uses the current name of a renamed zone', () => {
    expect(TIME_ZONES).toContain('Europe/Kyiv');
    expect(TIME_ZONES).not.toContain('Europe/Kiev');
  });
});

describe('useSourceTimezones', () => {
  it('returns every time zone as an option titled by its id', () => {
    const { result } = renderHook(() => useSourceTimezones());

    expect(result.current.data).toHaveLength(TIME_ZONES.length);
    expect(result.current.data).toContainEqual({
      id: 'Europe/Warsaw',
      title: 'Europe/Warsaw',
    });
  });

  it('keeps the same array across renders', () => {
    const { result, rerender } = renderHook(() => useSourceTimezones());
    const first = result.current.data;

    rerender();

    expect(result.current.data).toBe(first);
  });
});
