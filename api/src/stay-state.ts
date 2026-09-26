import { ApiError } from './errors.js';

export type StayAction = 'check-in' | 'check-out' | 'no-show';

export function nextStayStatus(current: string, action: StayAction, checkIn: string, checkOut: string, today: string) {
  const target = action === 'check-in' ? 'checked_in' : action === 'check-out' ? 'checked_out' : 'no_show';
  if (current === target) return { status: target, reused: true };
  if (action === 'check-in') {
    if (current !== 'confirmed') throw new ApiError(409, 'Only confirmed bookings can be checked in');
    if (today < checkIn || today >= checkOut) throw new ApiError(409, 'Check-in is outside the stay window');
  } else if (action === 'check-out') {
    if (current !== 'checked_in') throw new ApiError(409, 'Only checked-in bookings can be checked out');
    if (today < checkIn) throw new ApiError(409, 'Cannot check out before arrival');
  } else {
    if (current !== 'confirmed') throw new ApiError(409, 'Only unarrived confirmed bookings can be marked no-show');
    if (today <= checkIn) throw new ApiError(409, 'No-show is available after the arrival day');
  }
  return { status: target, reused: false };
}
