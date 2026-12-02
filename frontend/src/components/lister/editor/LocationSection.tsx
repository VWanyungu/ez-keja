import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/hooks/use-language';
import type { MessageKey } from '@/i18n/messages';
import { formatCoordinate, parseCoordinate, roundCoordinate, textMatches, type Axis, type Point } from './coordinates';
import { FIELD, Field } from './fields';
import { LocationPicker } from './LocationPicker';

export interface CoordinatePatch {
  latitude?: number | null;
  longitude?: number | null;
}

interface LocationSectionProps {
  latitude: number | null;
  longitude: number | null;
  /** The chosen area's centre; null until an area is chosen. */
  areaCentre: Point | null;
  onChange: (patch: CoordinatePatch) => void;
  /** The form's own complaint (no location yet), shown once the form has been submitted. */
  error?: string;
}

type Geo = 'idle' | 'busy' | 'unsupported' | 'denied' | 'unavailable' | 'timeout';

const GEO_MESSAGE: Record<Exclude<Geo, 'idle' | 'busy'>, MessageKey> = {
  unsupported: 'lister.editor.location.unsupported',
  denied: 'lister.editor.location.denied',
  unavailable: 'lister.editor.location.unavailable',
  timeout: 'lister.editor.location.timeout',
};

const AXES = [
  { axis: 'lat', label: 'lister.editor.location.latitude', range: 'lister.editor.location.latRange' },
  { axis: 'lng', label: 'lister.editor.location.longitude', range: 'lister.editor.location.lngRange' },
] as const satisfies readonly { axis: Axis; label: MessageKey; range: MessageKey }[];

/**
 * Where the building is, three ways: type the latitude and longitude, press "Use my location" / "Use the area centre",
 * or open the map and click or drag the pin. Any one is enough; the map is optional and hidden until asked for. Each input keeps its own text and only pushes a
 * number to the form once the text reads as one, so typing "-1." is never rewritten under the user.
 */
export function LocationSection({ latitude, longitude, areaCentre, onChange, error }: LocationSectionProps) {
  const { t } = useLanguage();
  const [text, setText] = useState({ lat: formatCoordinate(latitude), lng: formatCoordinate(longitude) });
  const [focused, setFocused] = useState<Axis | null>(null);
  const [geo, setGeo] = useState<Geo>('idle');
  // The map only loads when asked for; the coordinates work without it.
  const [showMap, setShowMap] = useState(false);

  // A pin, a button or a saved building changed the numbers: show them, unless the text already says the same.
  const [seen, setSeen] = useState({ latitude, longitude });
  if (seen.latitude !== latitude || seen.longitude !== longitude) {
    setSeen({ latitude, longitude });
    setText((prev) => ({
      lat: textMatches(prev.lat, 'lat', latitude) ? prev.lat : formatCoordinate(latitude),
      lng: textMatches(prev.lng, 'lng', longitude) ? prev.lng : formatCoordinate(longitude),
    }));
  }

  const pin = useMemo(() => (latitude !== null && longitude !== null ? { lat: latitude, lng: longitude } : null), [latitude, longitude]);

  const type = (axis: Axis, raw: string) => {
    setText((prev) => ({ ...prev, [axis]: raw }));
    const parsed = parseCoordinate(raw, axis);
    // Text that is not a usable number counts as "not set", so the form cannot be saved with a stale coordinate.
    const value = parsed.ok ? parsed.value : null;
    onChange(axis === 'lat' ? { latitude: value } : { longitude: value });
  };

  const leave = (axis: Axis) => {
    setFocused(null);
    const parsed = parseCoordinate(text[axis], axis);
    if (parsed.ok) setText((prev) => ({ ...prev, [axis]: formatCoordinate(parsed.value) }));
  };

  const setPoint = ({ lat, lng }: Point) => onChange({ latitude: roundCoordinate(lat), longitude: roundCoordinate(lng) });

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeo('unsupported');
      return;
    }
    setGeo('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setGeo('idle');
        setPoint({ lat: coords.latitude, lng: coords.longitude });
      },
      (failure) => setGeo(failure.code === failure.PERMISSION_DENIED ? 'denied' : failure.code === failure.TIMEOUT ? 'timeout' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  /** A number out of range is flagged at once; text that is not a number yet waits until the user leaves the box. */
  const problem = (axis: Axis, range: MessageKey) => {
    const parsed = parseCoordinate(text[axis], axis);
    if (parsed.ok) return undefined;
    if (parsed.error === 'range') return t(range);
    return focused === axis ? undefined : t('lister.editor.location.invalid');
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        {AXES.map(({ axis, label, range }) => {
          const message = problem(axis, range);
          return (
            <Field key={axis} label={t(label)} error={message}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={text[axis]}
                  aria-invalid={message ? true : undefined}
                  className={FIELD}
                  onFocus={() => setFocused(axis)}
                  onBlur={() => leave(axis)}
                  onChange={(e) => type(axis, e.target.value)}
                />
              )}
            </Field>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="soft" disabled={geo === 'busy'} onClick={locate} className="px-4 py-2.5 text-sm">
          {geo === 'busy' ? t('lister.editor.location.locating') : t('lister.editor.location.useMine')}
        </Button>
        <Button type="button" variant="soft" disabled={!areaCentre} onClick={() => areaCentre && setPoint(areaCentre)} className="px-4 py-2.5 text-sm">
          {t('lister.editor.location.useArea')}
        </Button>
        <Button type="button" variant="soft" aria-expanded={showMap} onClick={() => setShowMap((open) => !open)} className="px-4 py-2.5 text-sm">
          {showMap ? t('lister.editor.location.hideMap') : t('lister.editor.location.useMap')}
        </Button>
      </div>
      {geo !== 'idle' && geo !== 'busy' && (
        <p role="status" className="text-xs leading-5 text-muted-foreground">
          {t(GEO_MESSAGE[geo])}
        </p>
      )}

      {showMap && (
        <LocationPicker value={pin} fallback={areaCentre} onChange={setPoint} label={t('lister.editor.building.map')} className="h-[240px] md:h-[280px]" />
      )}

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
