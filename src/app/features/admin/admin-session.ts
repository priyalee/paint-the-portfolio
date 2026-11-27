import { Injectable, inject, signal } from '@angular/core';
import { ApiResult, api } from '@core/api';
import { PostcardAlerts } from '@core/postcard-alerts';

const TOKEN = 'ink-pigment:admin-session';
/** Where older versions kept the admin key itself; cleared on sight. */
const OLD_KEY = 'ink-pigment:admin-key';

export type Credentials = { username: string; password: string } | { key: string };
type SignIn = { token: string; username: string | null; via: 'password' | 'key' };

/**
 * The owner's sign-in for this tab. Signing in (username + password, or the
 * recovery key) returns a session token; only that token is kept, in
 * sessionStorage, so it is forgotten when the tab closes. The password and
 * the recovery key are never stored.
 */
@Injectable({ providedIn: 'root' })
export class AdminSession {
  readonly token = signal(read());
  readonly signedIn = signal(false);
  /** The owner's username, or null until one is set up on the Account tab. */
  readonly username = signal<string | null>(null);
  /** How this sign-in happened: the recovery key allows resetting the password without the old one. */
  readonly via = signal<'password' | 'key'>('password');
  private readonly alerts = inject(PostcardAlerts);

  async login(credentials: Credentials): Promise<ApiResult<SignIn>> {
    const res = await api<SignIn>('/admin/login', { method: 'POST', body: credentials });
    if (res.ok) {
      this.token.set(res.data.token);
      this.username.set(res.data.username);
      this.via.set(res.data.via);
      this.signedIn.set(true);
      write(res.data.token);
      // Give this device the postcard bell (a read-only key, never the sign-in).
      void this.alerts.setUp(this);
    }
    return res;
  }

  /** Picks up a sign-in from earlier in this tab, if it is still valid. */
  async resume(): Promise<void> {
    if (!this.token() || this.signedIn()) return;
    const res = await this.call<{ username: string | null; via: 'password' | 'key' }>('/admin/account');
    if (res.ok) {
      this.username.set(res.data.username);
      this.via.set(res.data.via);
      this.signedIn.set(true);
    } else if (res.status === 401) {
      this.forget();
    }
  }

  /** After the login was set or changed: other devices are signed out, this one carries on. */
  accountSaved(username: string): void {
    this.username.set(username);
    this.via.set('password');
    // The bell's key comes from the password, so fetch the new one.
    if (this.alerts.enabled()) void this.alerts.switchOn(this);
  }

  logout(): void {
    const token = this.token();
    if (token) void api('/admin/logout', { method: 'POST', key: token });
    this.forget();
  }

  async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
    const res = await api<T>(path, { ...init, key: this.token() });
    // The sign-in ended (expired, or the login changed on another device): back to the sign-in form.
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

  private forget(): void {
    this.token.set('');
    this.username.set(null);
    this.via.set('password');
    this.signedIn.set(false);
    write('');
  }
}

function read(): string {
  try {
    sessionStorage.removeItem(OLD_KEY);
    return sessionStorage.getItem(TOKEN) ?? '';
  } catch {
    return '';
  }
}

function write(token: string): void {
  try {
    if (token) sessionStorage.setItem(TOKEN, token);
    else sessionStorage.removeItem(TOKEN);
  } catch {
    /* ignore */
  }
}
