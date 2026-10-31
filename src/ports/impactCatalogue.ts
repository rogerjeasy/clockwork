import type { ImpactCatalogue } from '@clockwork/shared/impact';
import type { SettingStore } from './settings';

/** The stored catalogue and the version it was read at. */
export interface StoredCatalogue {
  readonly catalogue: ImpactCatalogue;
  readonly version: number;
}

/**
 * The installation's impact catalogue (ADR-24), kept as a log of versions like
 * the other site-wide settings (F1.2 C4).
 */
export interface ImpactCataloguePort extends SettingStore<ImpactCatalogue> {
  get(): Promise<StoredCatalogue | null>;
}
