export interface ToastMessage {
  id: number;
  text: string;
}

type Handler = (toast: ToastMessage) => void;

let push: Handler | null = null;
let nextId = 0;

/**
 * A rollback needs to say so, otherwise the row quietly reappears later. One
 * line, one place, no stack: a second message replaces the first.
 */
export function notify(text: string) {
  push?.({ id: ++nextId, text });
}

export function subscribeToToasts(handler: Handler) {
  push = handler;
  return () => {
    if (push === handler) push = null;
  };
}
