export type Cancellation = {
  id: string; bookingId: string; reason: string;
  status: 'pending' | 'approved' | 'declined' | 'withdrawn';
  decisionNote: string | null; createdAt: string; decidedAt: string | null;
};
