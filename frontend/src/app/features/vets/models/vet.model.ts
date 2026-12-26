export interface Vet {
  id: string;
  editVersion: number;
  canDelete?: boolean;
  name: string;
  address: string | null;
  phoneNumber: string | null;
  registrationNumber: string | null;
  notes: string | null;
}

export interface CreateVetRequest {
  name: string;
  address: string | null;
  phoneNumber: string | null;
  registrationNumber: string | null;
  notes: string | null;
}

export interface UpdateVetRequest extends CreateVetRequest {
  expectedEditVersion: number;
}

export interface VetLookup {
  id: string;
  name: string;
}

export interface VetOverviewItem {
  id: string;
  name: string;
  address: string | null;
}
