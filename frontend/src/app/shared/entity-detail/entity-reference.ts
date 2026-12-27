import type { Stay } from '../../features/stays/models/stay.model';

export type EntityType = 'owner' | 'cat' | 'vet' | 'stay';

export interface CalendarStayMarker {
  eventId: string;
  date: string;
}

export interface EntityReference {
  entityType: EntityType;
  entityId: string;
  returnUrl?: string;
  calendarStayMarker?: CalendarStayMarker;
}

export type EntityDetailUpdate = EntityReference | Stay;
