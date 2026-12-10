export type StayMovementType = 'ARRIVAL' | 'DEPARTURE';

export interface StayActualMovement {
  occurredAt: string;
  recordedBy: string;
  correctedBy: string | null;
}

export interface StayActualMovements {
  arrival: StayActualMovement | null;
  departure: StayActualMovement | null;
}
