import { getSlotStatus } from './slotStatus';

function formatISTDate(date) {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;

  return `${year}-${month}-${day}`;
}

export function getTodayISTDate() {
  return formatISTDate(new Date());
}

function getNext14Days() {
  const today = getTodayISTDate();
  const [year, month, day] = today.split('-').map(Number);

  return Array.from({ length: 14 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1, day + i, 12));
    return formatISTDate(date);
  });
}

function formatSlotTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SlotPicker({
  selectedDate,
  onDateChange,
  slots = [],
  selectedSlot,
  onSelectSlot,
  durationMinutes = 60,
}) {
  const days = getNext14Days();

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-semibold text-charcoal">Select a date</p>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {days.map((day) => {
            const active = day === selectedDate;
            return (
              <button
                key={day}
                type="button"
                onClick={() => onDateChange(day)}
                className={`shrink-0 rounded-control border px-3 py-2 text-xs font-semibold ${
                  active
                    ? 'border-accent bg-accent text-offwhite'
                    : 'border-charcoal/20 bg-offwhite text-charcoal hover:border-charcoal/40'
                }`}
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-charcoal">
            Available {durationMinutes}-minute slots (IST)
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-charcoal/70">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-charcoal/30 bg-offwhite" />
              Available
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-rose-300 bg-rose-50" />
              Booked
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm border border-charcoal/15 bg-charcoal/10" />
              Past / Unavailable
            </span>
          </div>
        </div>

        {slots.length === 0 ? (
          <p className="rounded-lg border border-charcoal/10 bg-charcoal/[0.02] p-3 text-sm text-charcoal/60">
            Mentor is not available on this date. Try another day.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {slots.map((slot) => {
              const status = getSlotStatus(slot);
              const isSelected = selectedSlot?.startAt === slot.startAt;
              const isAvailable =
                status === 'available' &&
                slot.available === true &&
                slot.isPast !== true &&
                slot.past !== true &&
                slot.isBooked !== true &&
                slot.booked !== true;

              let stateClasses =
                'border-charcoal/20 bg-offwhite text-charcoal hover:border-charcoal/45';
              let subLabel = '';
              let title = 'Available — click to select';

              if (isSelected && isAvailable) {
                stateClasses = 'border-accent bg-accent text-offwhite';
              } else if (status === 'booked') {
                stateClasses =
                  'cursor-not-allowed border-rose-200 bg-rose-50/70 text-rose-700/70';
                subLabel = 'Booked';
                title = 'This time slot is already booked';
              } else if (status === 'outside_availability' || status === 'unavailable') {
                stateClasses =
                  'cursor-not-allowed border-charcoal/10 bg-charcoal/5 text-charcoal/40';
                subLabel = 'Unavailable';
                title =
                  status === 'outside_availability'
                    ? 'Outside mentor availability'
                    : 'This time slot is unavailable';
              } else if (!isAvailable) {
                stateClasses =
                  'cursor-not-allowed border-charcoal/10 bg-charcoal/5 text-charcoal/40';
                subLabel = 'Past';
                title = 'This time has already passed';
              }

              return (
                <button
                  key={slot.startAt}
                  type="button"
                  disabled={!isAvailable}
                  title={title}
                  onClick={() => onSelectSlot(slot)}
                  className={`flex flex-col items-center justify-center rounded-control border px-2.5 py-2 text-xs font-semibold transition-colors ${stateClasses}`}
                >
                  <span className={status === 'booked' ? 'line-through' : ''}>
                    {formatSlotTime(slot.startAt)}
                  </span>
                  {subLabel && (
                    <span className="mt-0.5 text-[10px] font-normal">{subLabel}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
