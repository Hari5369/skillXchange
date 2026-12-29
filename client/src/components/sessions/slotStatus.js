export function getSlotStatus(slot, now = Date.now()) {
  if (slot?.status) return slot.status;
  if (slot?.isBooked === true || slot?.booked === true) return 'booked';
  if (slot?.isPast === true || slot?.past === true) return 'past';
  if (slot?.endAt && new Date(slot.endAt).getTime() <= now) return 'past';
  if (slot?.available === true) return 'available';
  return 'unavailable';
}
