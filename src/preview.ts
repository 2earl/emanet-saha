/**
 * Preview (emanet-core docs/DESIGN.md §23): until Emanet is cleared to serve, every page says so
 * and nobody new can start an application. The core decides; when it can't be asked, Saha says
 * preview. The answer is kept for a minute so a page costs no more than before.
 */
import { core } from './core';

let known: { until: number; preview: boolean } | null = null;

export async function isPreview(env: Env, nowMs: number = Date.now()): Promise<boolean> {
  if (known && known.until > nowMs) return known.preview;
  let preview = true;
  try {
    const status = await core(env).status();
    if (status.ok) preview = status.value.preview;
  } catch (error) {
    console.error('service status unavailable', error instanceof Error ? error.name : 'unknown');
  }
  known = { until: nowMs + 60_000, preview };
  return preview;
}

/** Tests only: forget the kept answer. */
export function forgetPreview(): void {
  known = null;
}

export const PREVIEW_NOTE =
  '<aside class="preview-note" role="note"><strong>Preview</strong> <span>Emanet does not provide its service yet: the company that will run it is still being set up and the agreements are drafts. No applications are accepted and no work is paid.</span></aside>';

/** The note at the top of the page's main content. */
export function withPreviewNote(html: string): string {
  return html.replace('<main id="main">', `<main id="main">\n${PREVIEW_NOTE}`);
}
