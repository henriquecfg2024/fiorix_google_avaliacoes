export interface OnrOfficialValidationError {
  path: string;
  code: string;
  message: string;
  propertyIndex?: number;
  field?: string;
  expected?: string;
  received?: string;
  line?: number;
}

export interface OnrOfficialRawResult {
  valid: boolean;
  document?: unknown;
  version?: string | null;
  propertyType?: 'rural' | 'urbano' | string | null;
  total?: number;
  errors: OnrOfficialValidationError[];
}

export function validatePropertyImport(
  bytes: Uint8Array,
  options?: { wizard?: boolean },
): OnrOfficialRawResult;
