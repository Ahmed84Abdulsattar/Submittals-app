/** D43 project photo: banner, portfolio mosaic, thumbnail, settings picker (re-exported by src/index.ts). */
export { CENTRE, clampFocal, focalPosition, focalText } from './focal';
export type { FocalPoint } from './focal';
export { ProjectHero } from './project-hero';
export { PhotoFacts } from './photo-facts';
export type { PhotoFact, PhotoFactsProps } from './photo-facts';
export type { ProjectHeroProps } from './project-hero';
export { ProjectMosaic, mosaicColumns } from './project-mosaic';
export type { MosaicLinkComponent, ProjectMosaicProps, ProjectMosaicTile } from './project-mosaic';
export { ProjectCarousel } from './project-carousel';
export type { ProjectCarouselProps } from './project-carousel';
export { MOSAIC_DWELL_MS } from './use-mosaic-cycle';
export { ProjectCover } from './project-cover';
export type { ProjectCoverProps } from './project-cover';
export { ProjectThumb } from './project-thumb';
export type { ProjectThumbProps, ProjectThumbSize } from './project-thumb';
export { PhotoField } from './photo-field';
export type { PhotoFieldProps, PhotoFieldValue } from './photo-field';
export { BANNER_CROPS, CropPreview } from './photo-previews';
export type { CropPreviewProps } from './photo-previews';
export { focalForKey } from './focal-picker';
export {
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  formatFileSize,
  photoHint,
  validatePhotoFile,
} from './photo-validate';
export type { PhotoRules } from './photo-validate';
