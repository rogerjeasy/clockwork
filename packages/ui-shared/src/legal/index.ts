// A separate entry point so surfaces can lazy-load dialogs: the form and its
// dependencies stay out of every surface's initial bundle.
export {
  ConfirmLegalAction,
  type ConfirmLegalActionProps,
  type RecordField,
} from './ConfirmLegalAction';
export { DialogFrame, type DialogFrameProps } from './DialogFrame';
