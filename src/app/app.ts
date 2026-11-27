import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ViewportScroller } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { siteRegionIds, studioRegionIds } from '@core/chapters';
import { ContentStore } from '@core/content-store';
import { PaintState } from '@core/paint-state';
import { CelebrationLayer } from '@layout/celebration-layer/celebration-layer';
import { ConnectionBanner } from '@layout/connection-banner/connection-banner';
import { ContentEditor } from '@layout/content-editor/content-editor';
import { Footer } from '@layout/footer/footer';
import { Navbar } from '@layout/navbar/navbar';
import { PageNav } from '@layout/page-nav/page-nav';
import { PostcardBell } from '@layout/postcard-bell/postcard-bell';
import { PostcardDialog } from '@layout/postcard-dialog/postcard-dialog';
import { PaintDock } from '@layout/paint-dock/paint-dock';
import { PaintBlock } from '@shared/paint/paint-block.directive';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    Navbar,
    PaintDock,
    Footer,
    ContentEditor,
    CelebrationLayer,
    PageNav,
    PostcardDialog,
    PostcardBell,
    ConnectionBanner,
    PaintBlock,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  /** On /admin the office shows on its own, without the site's navbar, footer and paint tools. */
  protected readonly isAdmin = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => isAdminUrl(this.router.url)),
      startWith(isAdminUrl(location.pathname)),
    ),
    { initialValue: isAdminUrl(location.pathname) },
  );

  constructor() {
    // Instantiate early so theme/palette CSS variables are applied on first paint.
    const paint = inject(PaintState);
    // Site progress counts every region on every page, opened or not.
    const content = inject(ContentStore).content;
    effect(() => paint.setKnown('site', siteRegionIds(content())));
    paint.setKnown('studio', studioRegionIds());
    // Keep anchor targets clear of the fixed navbar.
    inject(ViewportScroller).setOffset([0, 80]);
  }
}

function isAdminUrl(url: string): boolean {
  return /^\/admin(?:[/?#]|$)/.test(url);
}
