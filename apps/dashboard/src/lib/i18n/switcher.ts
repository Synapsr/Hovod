import type { Locale } from './locales.js';

/** How a language change ended. Only `shown` means the interface is now in `locale`. */
export type LocaleChangeResult =
  | { status: 'shown'; locale: Locale }
  /** A later choice was made while this one was loading: it was dropped. */
  | { status: 'superseded'; locale: Locale }
  /** Its messages could not be loaded (offline, a deploy replaced the chunk): nothing changed. */
  | { status: 'failed'; locale: Locale; error: unknown };

export interface LocaleSwitcherOptions<T> {
  load: (locale: Locale) => Promise<T>;
  /** Puts the loaded messages on screen. Called for the latest choice only. */
  show: (locale: Locale, messages: T) => void;
}

/**
 * Language changes, last choice wins: each request loads its messages, and only
 * the most recent request is shown and committed. A slower earlier load that
 * finishes afterwards is dropped, so the caller can remember a choice (in the
 * browser, on the account) only once it reports `shown`.
 */
export function createLocaleSwitcher<T>({ load, show }: LocaleSwitcherOptions<T>) {
  let latest = 0;
  return async function request(locale: Locale): Promise<LocaleChangeResult> {
    const id = ++latest;
    let messages: T;
    try {
      messages = await load(locale);
    } catch (error) {
      return id === latest ? { status: 'failed', locale, error } : { status: 'superseded', locale };
    }
    if (id !== latest) return { status: 'superseded', locale };
    show(locale, messages);
    return { status: 'shown', locale };
  };
}

export interface LocaleRuntimeOptions<T> {
  load: (locale: Locale) => Promise<T>;
  /** The locale on screen when the runtime starts. */
  initial: Locale;
  /** Puts the messages on screen. */
  render: (locale: Locale, messages: T) => void;
  /** Announces a change of the language on screen (not a re-pick of the same one). */
  announce?: (locale: Locale, messages: T) => void;
  /** Remembers the choice in this browser. */
  store?: (locale: Locale) => void;
}

/**
 * What `setLocale` does: the last choice wins, it is announced when the screen
 * changes, and remembered only once shown. Never rejects.
 */
export function createLocaleRuntime<T>({ load, initial, render, announce, store }: LocaleRuntimeOptions<T>) {
  let onScreen = initial;
  const request = createLocaleSwitcher<T>({
    load,
    show: (locale, messages) => {
      const changed = onScreen !== locale;
      onScreen = locale;
      render(locale, messages);
      if (changed) announce?.(locale, messages);
    },
  });
  return {
    /** The locale currently on screen. */
    get locale() { return onScreen; },
    async setLocale(locale: Locale, { remember = true }: { remember?: boolean } = {}): Promise<LocaleChangeResult> {
      const result = await request(locale);
      if (result.status === 'shown' && remember) store?.(locale);
      return result;
    },
    /** Records a locale put on screen outside `setLocale` (the first load's English fallback). */
    shown(locale: Locale) { onScreen = locale; },
  };
}

/** How saving a language on the account ended. Only `saved` is the account's final value. */
export type AccountLocaleSaveResult =
  | { status: 'saved'; locale: Locale }
  /** A later choice replaced this one before or after it was sent. */
  | { status: 'superseded'; locale: Locale }
  /** Already the account's language (or what the queued writes will leave): nothing sent. */
  | { status: 'unchanged'; locale: Locale }
  | { status: 'failed'; locale: Locale; error: unknown };

type Waiter = (result: AccountLocaleSaveResult) => void;

interface Write {
  locale: Locale;
  save: (locale: Locale) => Promise<unknown>;
  waiters: Waiter[];
}

interface UserQueue {
  /** The write in flight. */
  sending: Write;
  /** Latest choice waiting for the write in flight to finish. */
  pending: Write | null;
}

/**
 * One write at a time per account, and only the latest choice is sent next: a
 * burst A → B → C sends A, then C (B is dropped), so the account always ends on
 * the last choice whatever order the responses come back in. Lives at module
 * level, outside any dialog, so closing the picker never loses a pending write.
 */
export function createAccountLocaleQueue() {
  const queues = new Map<string, UserQueue>();

  function run(userId: string, write: Write) {
    const queue: UserQueue = { sending: write, pending: null };
    queues.set(userId, queue);
    const settle = (outcome: { ok: true } | { ok: false; error: unknown }) => {
      const next = queue.pending;
      if (next) {
        // A newer choice is waiting: this write is not the account's final value.
        for (const w of write.waiters) w({ status: 'superseded', locale: write.locale });
        run(userId, next);
        return;
      }
      queues.delete(userId);
      const result: AccountLocaleSaveResult = outcome.ok
        ? { status: 'saved', locale: write.locale }
        : { status: 'failed', locale: write.locale, error: outcome.error };
      for (const w of write.waiters) w(result);
    };
    let sent: Promise<unknown>;
    try {
      sent = write.save(write.locale);
    } catch (error) {
      sent = Promise.reject(error);
    }
    sent.then(() => settle({ ok: true }), (error: unknown) => settle({ ok: false, error }));
  }

  return {
    /**
     * Saves `locale` for `userId`. `saved` is the account's language as last
     * known (it skips a write that would change nothing); `save` sends one write.
     */
    request(userId: string, locale: Locale, saved: string | null, save: (locale: Locale) => Promise<unknown>): Promise<AccountLocaleSaveResult> {
      return new Promise((resolve) => {
        const queue = queues.get(userId);
        if (!queue) {
          if (saved === locale) resolve({ status: 'unchanged', locale });
          else run(userId, { locale, save, waiters: [resolve] });
          return;
        }
        // A write is in flight: replace whatever was waiting behind it.
        const previous = queue.pending;
        queue.pending = null;
        if (previous) for (const w of previous.waiters) w({ status: 'superseded', locale: previous.locale });
        if (queue.sending.locale === locale) {
          // The write in flight already carries this choice: its outcome is this one's.
          queue.sending.waiters.push(resolve);
          return;
        }
        queue.pending = { locale, save, waiters: [resolve] };
      });
    },
  };
}

/** The signed-in account a choice is also saved on. */
export interface AccountLocaleTarget {
  userId: string;
  /** The account's language as last known (null: never chosen). */
  saved: string | null;
  /** Called once the account holds this choice and no later one is on its way. */
  onSaved?: (userId: string, locale: Locale) => void;
}

export interface ChooseLocaleDeps {
  setLocale: (locale: Locale) => Promise<LocaleChangeResult>;
  /** Tells the user the language could not be loaded; `retry` makes the same choice again. */
  onFailed: (locale: Locale, retry: () => void) => void;
  queue: ReturnType<typeof createAccountLocaleQueue>;
  /** Sends one account write. */
  save: (locale: Locale) => Promise<unknown>;
  onSaveFailed?: (error: unknown) => void;
}

/**
 * A choice made in a picker: switch, then save it on `account` only once it is
 * on screen. A failed load changes nothing and offers a retry; a superseded
 * choice is dropped silently.
 */
export async function chooseLocale(locale: Locale, deps: ChooseLocaleDeps, account?: AccountLocaleTarget): Promise<LocaleChangeResult> {
  const result = await deps.setLocale(locale);
  if (result.status === 'failed') {
    deps.onFailed(locale, () => { void chooseLocale(locale, deps, account); });
  } else if (result.status === 'shown' && account) {
    void deps.queue.request(account.userId, locale, account.saved, deps.save).then((saved) => {
      if (saved.status === 'saved') account.onSaved?.(account.userId, locale);
      else if (saved.status === 'failed') deps.onSaveFailed?.(saved.error);
    });
  }
  return result;
}
