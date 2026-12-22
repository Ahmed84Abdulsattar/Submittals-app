import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, renderAction, settle } from '@/shared/api/test-api';
import { useDeleteLesson, useReviewLesson, useSubmitLesson, useWithdrawChange } from './use-lessons';

afterEach(cleanup);

const review = { decision: 'approve', expectedUpdatedAt: '2026-12-01T08:00:00.000Z' } as const;

describe('a double click sends one request (a second would be a conflict after the success)', () => {
  it('delete', async () => {
    const deleteLesson = vi.fn<ApiClient['deleteLesson']>(hang);
    clickTwice(renderAction(() => { const m = useDeleteLesson(); return () => m.mutate('l1'); }, { deleteLesson }));
    await settle();
    expect(deleteLesson).toHaveBeenCalledTimes(1);
  });

  it('submit', async () => {
    const submitLesson = vi.fn<ApiClient['submitLesson']>(hang);
    clickTwice(renderAction(() => { const m = useSubmitLesson(); return () => m.mutate('l1'); }, { submitLesson }));
    await settle();
    expect(submitLesson).toHaveBeenCalledTimes(1);
  });

  it('review', async () => {
    const reviewLesson = vi.fn<ApiClient['reviewLesson']>(hang);
    clickTwice(renderAction(() => { const m = useReviewLesson(); return () => m.mutate({ lessonId: 'l1', input: review }); }, { reviewLesson }));
    await settle();
    expect(reviewLesson).toHaveBeenCalledTimes(1);
  });

  it('withdraw a proposed change', async () => {
    const withdrawLessonChange = vi.fn<ApiClient['withdrawLessonChange']>(hang);
    clickTwice(renderAction(() => { const m = useWithdrawChange(); return () => m.mutate('l1'); }, { withdrawLessonChange }));
    await settle();
    expect(withdrawLessonChange).toHaveBeenCalledTimes(1);
  });
});
