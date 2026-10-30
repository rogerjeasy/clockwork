import type { ImpactCatalogue } from '@clockwork/shared/impact';

/** The stored catalogue and the version it was read at. */
export interface StoredCatalogue {
  readonly catalogue: ImpactCatalogue;
  readonly version: number;
}

/** The installation's impact catalogue (ADR-24): one document, written compare-and-set. */
export interface ImpactCataloguePort {
  get(): Promise<StoredCatalogue | null>;
  /**
   * Saves the catalogue if the stored version is still `expected` (null: none
   * is stored yet). False when another write got there first: reread and retry.
   */
  save(catalogue: ImpactCatalogue, expected: number | null): Promise<boolean>;
}
