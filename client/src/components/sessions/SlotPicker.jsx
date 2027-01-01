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

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function dayParts(day) {
  const [, month, date] = day.split('-');
  return { date, month: MONTHS[Number(month) - 1] || month };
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
    <div>
      <div>
        <span className="mono" style={{ fontSize: 9.5 }}>select a date</span>
        <div className="dates">
          {days.map((day) => {
            const active = day === selectedDate;
            const { date, month } = dayParts(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() => onDateChange(day)}
                className={`date${active ? ' date--on' : ''}`}
                title={day}
              >
                {date}
                <b>{month}</b>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginTop: 20 }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="mono" style={{ fontSize: 9.5 }}>
            {durationMinutes}-minute slots (IST)
          </span>
          <div className="legend">
            <span><i />available</span>
            <span><i className="b" />booked</span>
            <span><i className="c" />selected</span>
          </div>
        </div>

        {slots.length === 0 ? (
          <p className="mono" style={{ marginTop: 14 }}>mentor is not available on this date</p>
        ) : (
          <div className="slotgrid">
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

              let stateClass = '';
              let subLabel = '';
              let title = 'Available — click to select';

              if (isSelected && isAvailable) {
                stateClass = ' slot2--on';
              } else if (status === 'booked') {
                stateClass = ' slot2--off';
                subLabel = 'booked';
                title = 'This time slot is already booked';
              } else if (status === 'outside_availability' || status === 'unavailable') {
                stateClass = ' slot2--off';
                subLabel = 'unavailable';
                title =
                  status === 'outside_availability'
                    ? 'Outside mentor availability'
                    : 'This time slot is unavailable';
              } else if (!isAvailable) {
                stateClass = ' slot2--off';
                subLabel = 'past';
                title = 'This time has already passed';
              }

              return (
                <button
                  key={slot.startAt}
                  type="button"
                  disabled={!isAvailable}
                  title={title}
                  onClick={() => onSelectSlot(slot)}
                  className={`slot2${stateClass}`}
                >
                  <span>{formatSlotTime(slot.startAt)}</span>
                  {subLabel && <small>{subLabel}</small>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
