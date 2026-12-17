import { describe, expect, it } from 'vitest';
import { submittalQueryFromParams, submittalQueryToParams } from './index';

const roundTrip = (category: string[]) => {
  const params = submittalQueryToParams({ logType: 'SD', category });
  const read = submittalQueryFromParams(new URLSearchParams(params.toString()));
  return read.success ? read.data.category : read.error.issues;
};

describe('lists in a query string', () => {
  it('keeps a value that has a comma as one value', () => {
    const values = ['2.01 Curtain Wall, Windows & Glazing', 'Lifts'];
    expect(roundTrip(values)).toEqual(values);
  });

  it('keeps percent signs, also when they look like an escaped comma', () => {
    const values = ['100% design', 'A%2CB', 'A%252CB', '%25'];
    expect(roundTrip(values)).toEqual(values);
  });

  it('reads the links made before, where a percent sign was written as it is', () => {
    const read = submittalQueryFromParams(new URLSearchParams({ logType: 'SD', category: '100% design,Lifts' }));
    expect(read.success && read.data.category).toEqual(['100% design', 'Lifts']);
  });
});
