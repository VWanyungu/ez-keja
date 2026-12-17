import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { passPath } from '@/components/pass/links';
import { useRecordContactEvent } from '@/hooks/queries/use-building-detail';
import { useAdEvent } from '@/hooks/queries/use-ads';
import { useLanguage } from '@/hooks/use-language';
import { isPassRequired } from '@/lib/api-errors';
import { wasFeatured } from '@/lib/featured';
import type { PublicContact, PublicSpaceType } from '@/types/building';

// The pages that carry `access` or gated fields; they are stale once the API says a pass is needed.
const GATED_ROOTS: readonly unknown[] = ['search', 'buildings', 'space-types'];

/**
 * The call button of a space type: opens the contact dialog and counts the tap. Nothing is counted while no number is on screen (a guest
 * is asked to log in). A 403 PASS_REQUIRED (the pass ran out since the page loaded) closes the dialog and sends the visitor to /pass.
 * A phone tap on a building that was opened from a featured card also counts for its placement.
 */
export function useContactCall(buildingId: string) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();
  const record = useRecordContactEvent(buildingId);
  const adEvent = useAdEvent();
  const [target, setTarget] = useState<Pick<PublicSpaceType, 'id' | 'name'> | null>(null);

  const call = (spaceType: Pick<PublicSpaceType, 'id' | 'name'>, contact: PublicContact | null) => {
    setTarget(spaceType);
    if (!contact?.phone) return;
    record.mutate(spaceType.id, {
      onError: (err) => {
        if (!isPassRequired(err)) return;
        setTarget(null);
        toast.error(t('building.passToCall'));
        void queryClient.invalidateQueries({ predicate: (q) => GATED_ROOTS.includes(q.queryKey[0]) });
        navigate(passPath(`${pathname}${search}`, 'contact'));
      },
    });
    if (wasFeatured(buildingId)) adEvent.mutate({ kind: 'phone_tap', type: 'featured_building', id: buildingId });
  };

  return { target, call, close: () => setTarget(null) };
}
