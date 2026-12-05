import type { Board } from '@clockwork/shared';
import type { ModalRequest } from '@clockwork/ui-shared';
import {
  boardClock,
  createFakePlatform,
  renderWithPlatform,
  type FakeHandlers,
} from '@clockwork/ui-shared/testing';
import { App } from '../App';

/**
 * Renders the panel. A dialog it opens renders as the real modal surface, a
 * second copy of the app with the modal context, as Forge loads it; closing
 * it hands the payload back to the panel.
 */
/** `accountId` is the signed-in person, for actions offered on their own records. */
export function showPanel(board: Board, handlers: FakeHandlers = {}, accountId?: string) {
  const viewer = accountId === undefined ? {} : { accountId };
  const all: FakeHandlers = {
    'v1.clocks.getBoard': () => ({ ok: true, data: board }),
    ...handlers,
  };
  const now = boardClock(board);
  const opened: ModalRequest[] = [];
  const closed: unknown[] = [];
  const openModal = (request: ModalRequest) => {
    opened.push(request);
    const modal = renderWithPlatform(
      <App />,
      createFakePlatform({
        now,
        handlers: all,
        onCloseModal: (payload) => {
          closed.push(payload);
          modal.unmount();
          request.onClose(payload);
        },
      }),
      { modal: request.context, ...viewer },
    );
  };
  const panel = renderWithPlatform(
    <App />,
    createFakePlatform({ now, handlers: all, onOpenModal: openModal }),
    viewer,
  );
  return { opened, closed, unmount: panel.unmount };
}
