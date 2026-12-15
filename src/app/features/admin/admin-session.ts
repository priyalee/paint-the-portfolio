import { Injectable, inject, signal } from '@angular/core';
import { ApiResult, api } from '@core/api';
import { PostcardAlerts } from '@core/postcard-alerts';

/** Where older versions kept the sign-in (and before that the admin key); cleared on sight. */
const OLD_ENTRIES = ['ink-pigment:admin-session', 'ink-pigment:admin-key'];
/** This tab's sign-in, so a reload keeps it. sessionStorage is per tab and is emptied when the tab closes. */
const ENTRY = 'ink-pigment:admin-signin';

export interface Recovery {
  key: string;
  username: string;
  password: string;
}
type SignIn = { token: string; username: string };

/**
 * The owner's sign-in. The session token is kept in this tab's sessionStorage,
 * so reloading the page stays signed in; closing the tab forgets it, and
 * leaving the admin page or signing out ends it on the server too. A new tab
 * (or the next visit) starts at the sign-in screen. The password and the
 * recovery key are never stored.
 */
@Injectable({ providedIn: 'root' })
export class AdminSession {
  readonly token = signal('');
  readonly signedIn = signal(false);
  readonly username = signal<string | null>(null);
  private readonly alerts = inject(PostcardAlerts);

  constructor() {
    try {
      for (const entry of OLD_ENTRIES) sessionStorage.removeItem(entry);
      // After a reload: pick the sign-in back up. If it has expired meanwhile,
      // the first request gets a 401 and call() returns to the sign-in screen.
      const saved = JSON.parse(sessionStorage.getItem(ENTRY) ?? 'null') as SignIn | null;
      if (saved && typeof saved.token === 'string' && saved.token && typeof saved.username === 'string') {
        this.token.set(saved.token);
        this.username.set(saved.username);
        this.signedIn.set(true);
      }
    } catch {
      /* storage blocked or unreadable: start at the sign-in screen */
    }
  }

  /** Whether a login exists yet (otherwise the sign-in screen offers to create one). */
  async isSetUp(): Promise<boolean | null> {
    const res = await api<{ setUp: boolean }>('/admin/status');
    return res.ok ? res.data.setUp : null;
  }

  login(username: string, password: string): Promise<ApiResult<SignIn>> {
    return this.start(api<SignIn>('/admin/login', { method: 'POST', body: { username, password } }));
  }

  /** First set-up or a forgotten password: the recovery key plus the new login, then signed in with it. */
  recover(details: Recovery): Promise<ApiResult<SignIn>> {
    return this.start(api<SignIn>('/admin/recover', { method: 'POST', body: details }));
  }

  /** After the login was changed on the Account tab. */
  accountSaved(username: string, passwordChanged: boolean): void {
    this.username.set(username);
    this.remember();
    // The bell's key comes from the password, so fetch the new one.
    if (passwordChanged && this.alerts.enabled()) void this.alerts.switchOn(this);
  }

  logout(): void {
    const token = this.token();
    if (token) void api('/admin/logout', { method: 'POST', key: token });
    this.forget();
  }

  async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
    const res = await api<T>(path, { ...init, key: this.token() });
    // The sign-in ended (expired, or the password changed on another device): back to the sign-in screen.
    if (!res.ok && res.status === 401) this.forget();
    return res;
  }

  /** Loads a private image (e.g. a pending postcard) and returns an object URL for <img>. */
  async image(path: string): Promise<string | null> {
    try {
      const res = await fetch(path, { headers: { authorization: `Bearer ${this.token()}` } });
      return res.ok ? URL.createObjectURL(await res.blob()) : null;
    } catch {
      return null;
    }
  }

  private async start(request: Promise<ApiResult<SignIn>>): Promise<ApiResult<SignIn>> {
    const res = await request;
    if (res.ok) {
      this.token.set(res.data.token);
      this.username.set(res.data.username);
      this.signedIn.set(true);
      this.remember();
      // Give this device the postcard bell (a read-only key, never the sign-in).
      void this.alerts.setUp(this);
    }
    return res;
  }

  private remember(): void {
    try {
      sessionStorage.setItem(ENTRY, JSON.stringify({ token: this.token(), username: this.username() }));
    } catch {
      /* storage blocked: the sign-in still works, it just won't survive a reload */
    }
  }

  private forget(): void {
    this.token.set('');
    this.username.set(null);
    this.signedIn.set(false);
    try {
      sessionStorage.removeItem(ENTRY);
    } catch {
      /* ignore */
    }
  }
}
