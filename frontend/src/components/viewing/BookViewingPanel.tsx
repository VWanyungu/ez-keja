import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { loginPath } from '@/components/pass/links';
import { Bezel } from '@/components/lister/Bezel';
import { Field } from '@/components/lister/editor/fields';
import { Chip } from '@/components/lister/editor/fields';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/viewing/NativeSelect';
import { PassNotice } from '@/components/viewing/PassNotice';
import { QueueCard } from '@/components/viewing/QueueCard';
import { SlotPicker } from '@/components/viewing/SlotPicker';
import { useSession } from '@/hooks/queries/use-session';
import { useBookSlot, useBuildingSessions, useSessionSlots } from '@/hooks/queries/use-viewing-queue';
import { useLanguage } from '@/hooks/use-language';
import { formatDay, formatDayTime, formatTime } from '@/lib/datetime';
import { errorText, isPassRequired } from '@/lib/api-errors';
import type { BookableSpaceType } from '@/types/viewing-queue';

export interface BookViewingPanelProps {
  buildingId: string;
  /** The building's space types; only the ones with a vacant count above zero can be booked. */
  spaceTypes: BookableSpaceType[];
  /** Pre-selects a space type (the unit page passes its own). */
  spaceTypeId?: string;
  className?: string;
}

/**
 * "Book a viewing" for one building: its viewing sessions, a slot picker, the booking and the queue card after it.
 * Mount it on the building page (and the unit page with `spaceTypeId`). It asks a guest to log in, shows the pass lock when the API
 * answers PASS_REQUIRED, and is self-contained: it fetches the sessions and slots itself.
 */
export function BookViewingPanel({ buildingId, spaceTypes, spaceTypeId, className }: BookViewingPanelProps) {
  const { t, language } = useLanguage();
  const { pathname, search } = useLocation();
  const { user, isPending: sessionPending } = useSession();
  const sessionsQuery = useBuildingSessions(user ? buildingId : undefined);
  const book = useBookSlot();
  const [pickedSession, setPickedSession] = useState<string | null>(null);
  const [slotStart, setSlotStart] = useState<string | null>(null);
  const [pickedType, setPickedType] = useState<string>(spaceTypeId ?? '');

  const bookable = spaceTypes.filter((s) => s.vacantCount > 0);
  const sessions = sessionsQuery.data ?? [];
  const session = sessions.find((s) => s.id === pickedSession) ?? sessions[0];
  const slotsQuery = useSessionSlots(session?.id);
  const slots = slotsQuery.data ?? [];
  const typeId = bookable.some((s) => s.id === pickedType) ? pickedType : bookable[0]?.id;

  const title = <h2 className="text-xl font-semibold tracking-[-0.01em]">{t('viewingQueue.book.title')}</h2>;
  const shell = (body: React.ReactNode) => (
    <Bezel className={className} innerClassName="flex flex-col gap-5 p-6">
      {title}
      {body}
    </Bezel>
  );

  if (sessionPending) return shell(<LoadingState />);
  if (!user) {
    return shell(
      <>
        <p className="text-[15px] leading-6 text-muted-foreground">{t('viewingQueue.book.loginBody')}</p>
        <Button asChild variant="solid" className="w-fit px-5 py-2">
          <Link to={loginPath(`${pathname}${search}`)}>{t('viewingQueue.book.login')}</Link>
        </Button>
      </>,
    );
  }
  if (bookable.length === 0) return shell(<p className="text-[15px] leading-6 text-muted-foreground">{t('viewingQueue.book.fullyLet')}</p>);
  if (sessionsQuery.isPending) return shell(<LoadingState />);
  if (sessionsQuery.isError) {
    return shell(
      isPassRequired(sessionsQuery.error) ? (
        <PassNotice message={t('viewingQueue.pass.book')} />
      ) : (
        <ErrorState message={errorText(t, 'viewingQueue.err', sessionsQuery.error)} onRetry={() => void sessionsQuery.refetch()} />
      ),
    );
  }

  if (book.isSuccess) {
    const booked = book.data;
    return shell(
      <div className="flex flex-col gap-4">
        <p role="status" className="text-[15px] leading-6">
          {t('viewingQueue.book.confirmed', { when: formatDayTime(booked.slotStart, language) })}
        </p>
        <QueueCard position={booked.queue} />
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="solid" className="px-5 py-2">
            <Link to="/viewings">{t('viewingQueue.book.myViewings')}</Link>
          </Button>
          <Button variant="soft" className="px-5 py-2" onClick={() => book.reset()}>
            {t('viewingQueue.book.another')}
          </Button>
        </div>
      </div>,
    );
  }

  if (!session) return shell(<p className="text-[15px] leading-6 text-muted-foreground">{t('viewingQueue.book.noSessions')}</p>);

  const error = book.error;
  return shell(
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (typeId && slotStart) book.mutate({ sessionId: session.id, spaceTypeId: typeId, slotStart });
      }}
    >
      {sessions.length > 1 && (
        <div role="group" aria-label={t('viewingQueue.book.sessionLabel')} className="flex flex-wrap gap-2">
          {sessions.map((s) => (
            <Chip
              key={s.id}
              selected={s.id === session.id}
              onClick={() => {
                setPickedSession(s.id);
                setSlotStart(null);
                book.reset();
              }}
            >
              {formatDay(s.startsAt, language)}, {formatTime(s.startsAt, language)}–{formatTime(s.endsAt, language)}
            </Chip>
          ))}
        </div>
      )}
      {sessions.length === 1 && (
        <p className="text-[15px] font-medium">
          {formatDay(session.startsAt, language)}, {formatTime(session.startsAt, language)}–{formatTime(session.endsAt, language)}
        </p>
      )}
      {bookable.length > 1 && (
        <Field label={t('viewingQueue.book.spaceType')}>
          {(id) => (
            <NativeSelect id={id} value={typeId} onChange={(e) => setPickedType(e.target.value)}>
              {bookable.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      )}
      {slotsQuery.isPending ? (
        <LoadingState className="py-4" />
      ) : slots.length === 0 || slots.every((s) => s.remaining <= 0) ? (
        <p className="text-[15px] leading-6 text-muted-foreground">{t('viewingQueue.book.noSlots')}</p>
      ) : (
        <SlotPicker slots={slots} value={slotStart} onChange={setSlotStart} label={t('viewingQueue.book.slotLabel')} />
      )}
      {session.priorityEnabled && <p className="text-sm leading-5 text-muted-foreground">{t('viewingQueue.book.priorityHint')}</p>}
      {error && (isPassRequired(error) ? <PassNotice message={t('viewingQueue.pass.book')} /> : <p role="alert" className="text-sm text-destructive">{errorText(t, 'viewingQueue.err', error)}</p>)}
      <Button type="submit" variant="solid" className="w-fit px-6 py-2.5" disabled={!slotStart || !typeId || book.isPending}>
        {book.isPending ? t('viewingQueue.book.booking') : t('viewingQueue.book.submit')}
      </Button>
    </form>,
  );
}
