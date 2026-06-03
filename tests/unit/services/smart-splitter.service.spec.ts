import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../src/errors/app-error';
import { SmartSplitterService } from '../../../src/services/smart-splitter.service';

describe('SmartSplitterService', () => {
  const service = new SmartSplitterService();

  it('splits exactly when percentages divide the total cleanly', () => {
    const result = service.calculate({
      userId: 'user-1',
      totalCents: 1000,
      targets: [
        { accountId: 'a1', percentage: 30, isPrimary: false },
        { accountId: 'a2', percentage: 30, isPrimary: true },
        { accountId: 'a3', percentage: 40, isPrimary: false }
      ]
    });

    expect(result).toEqual([
      { accountId: 'a1', categoryId: undefined, percentage: 30, amountCents: 300, isRemainderReceiver: false },
      { accountId: 'a2', categoryId: undefined, percentage: 30, amountCents: 300, isRemainderReceiver: false },
      { accountId: 'a3', categoryId: undefined, percentage: 40, amountCents: 400, isRemainderReceiver: false }
    ]);
  });

  it('routes the remainder to the single primary account', () => {
    const result = service.calculate({
      userId: 'user-1',
      totalCents: 1000,
      targets: [
        { accountId: 'a1', percentage: 34, isPrimary: true },
        { accountId: 'a2', percentage: 33, isPrimary: false },
        { accountId: 'a3', percentage: 33, isPrimary: false }
      ]
    });

    expect(result).toEqual([
      { accountId: 'a1', categoryId: undefined, percentage: 34, amountCents: 340, isRemainderReceiver: false },
      { accountId: 'a2', categoryId: undefined, percentage: 33, amountCents: 330, isRemainderReceiver: false },
      { accountId: 'a3', categoryId: undefined, percentage: 33, amountCents: 330, isRemainderReceiver: false }
    ]);

    const remainderResult = service.calculate({
      userId: 'user-1',
      totalCents: 1001,
      targets: [
        { accountId: 'a1', percentage: 33, isPrimary: true },
        { accountId: 'a2', percentage: 33, isPrimary: false },
        { accountId: 'a3', percentage: 34, isPrimary: false }
      ]
    });

    expect(remainderResult).toEqual([
      { accountId: 'a1', categoryId: undefined, percentage: 33, amountCents: 331, isRemainderReceiver: true },
      { accountId: 'a2', categoryId: undefined, percentage: 33, amountCents: 330, isRemainderReceiver: false },
      { accountId: 'a3', categoryId: undefined, percentage: 34, amountCents: 340, isRemainderReceiver: false }
    ]);
  });

  it('rejects percentage sums that do not equal 100', () => {
    expect(() =>
      service.calculate({
        userId: 'user-1',
        totalCents: 1000,
        targets: [
          { accountId: 'a1', percentage: 30, isPrimary: true },
          { accountId: 'a2', percentage: 30, isPrimary: false },
          { accountId: 'a3', percentage: 30, isPrimary: false }
        ]
      })
    ).toThrowError(ValidationError);
  });

  it('rejects remainder cases without exactly one primary account', () => {
    expect(() =>
      service.calculate({
        userId: 'user-1',
        totalCents: 1001,
        targets: [
          { accountId: 'a1', percentage: 33, isPrimary: false },
          { accountId: 'a2', percentage: 33, isPrimary: false },
          { accountId: 'a3', percentage: 34, isPrimary: false }
        ]
      })
    ).toThrowError(ValidationError);

    expect(() =>
      service.calculate({
        userId: 'user-1',
        totalCents: 1001,
        targets: [
          { accountId: 'a1', percentage: 33, isPrimary: true },
          { accountId: 'a2', percentage: 33, isPrimary: true },
          { accountId: 'a3', percentage: 34, isPrimary: false }
        ]
      })
    ).toThrowError(ValidationError);
  });
});
