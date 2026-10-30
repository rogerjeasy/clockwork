// A separate entry point so surfaces can lazy-load dialogs: the modal and its
// dependencies stay out of every surface's initial bundle.
export {
  ConfirmLegalActionModal,
  type ConfirmLegalActionModalProps,
  type RecordField,
} from './ConfirmLegalActionModal';
