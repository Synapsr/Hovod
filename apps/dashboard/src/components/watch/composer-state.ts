/**
 * The comment composer's draft. Every edit (text or time chip) bumps
 * `revision`, so a reply to a send can tell whether the draft on screen is
 * still the one that was sent: only that one is cleared.
 */
export interface ComposerState {
  body: string;
  /** The time chip is attached to the comment. */
  attachTime: boolean;
  /** The moment kept once the viewer starts typing (null: follow the video). */
  frozenAt: number | null;
  revision: number;
}

export type ComposerAction =
  | { type: 'edit'; value: string; now: number }
  | { type: 'toggleTime'; now: number }
  /** The draft at `revision` was stored. */
  | { type: 'sent'; revision: number };

export const initialComposer: ComposerState = { body: '', attachTime: true, frozenAt: null, revision: 0 };

export function composerReducer(state: ComposerState, action: ComposerAction): ComposerState {
  switch (action.type) {
    case 'edit': {
      const typed = action.value.trim() !== '';
      return {
        ...state,
        body: action.value,
        frozenAt: !typed ? null : state.frozenAt ?? action.now,
        revision: state.revision + 1,
      };
    }
    case 'toggleTime':
      return state.attachTime
        ? { ...state, attachTime: false, revision: state.revision + 1 }
        : { ...state, attachTime: true, frozenAt: state.body.trim() ? action.now : null, revision: state.revision + 1 };
    case 'sent':
      // A newer draft typed while the comment was sending stays as it is.
      return action.revision === state.revision ? { ...initialComposer, revision: state.revision + 1 } : state;
    default:
      return state;
  }
}
