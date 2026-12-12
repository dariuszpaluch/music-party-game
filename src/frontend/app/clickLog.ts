// Dev only (`app.ts` loads it under `import.meta.env.DEV`, so a build has none of it): every click goes to the dev
// server, which writes it to `dev-logs/dev.log` next to the requests. With it an agent can replay what was clicked.

const NAME_MAX = 80;
/** The parts a person clicks on purpose. A click elsewhere names the element itself. */
const CLICKABLE = 'button, a, input, select, textarea, label, summary, [role], [data-testid]';

/**
 * The name of a clicked element: its `aria-label`, else its visible text, else its `data-testid`.
 * @param element - The element.
 */
const nameOf = (element: Element): string =>
  (
    element.getAttribute('aria-label') ||
    element.textContent?.replace(/\s+/g, ' ').trim() ||
    element.getAttribute('data-testid') ||
    ''
  ).slice(0, NAME_MAX);

/**
 * Where the click was: the outermost `data-testid` above it (the screen, e.g. `phone-game`) and the open dialog, if any.
 * @param element - The clicked element.
 */
const viewOf = (element: Element): string => {
  let outer = '';
  for (let node: Element | null = element; node; node = node.parentElement) {
    outer = node.getAttribute('data-testid') ?? outer;
  }
  const dialog = element.closest('dialog, [role="dialog"], [role="alertdialog"]');
  const dialogName = dialog && (dialog.getAttribute('aria-label') || dialog.getAttribute('data-testid') || 'dialog');
  return [outer, dialogName].filter(Boolean).join(' > ');
};

/**
 * Sends every click (capture phase, so a click that a handler stops is still seen) to `POST /api/dev/click`.
 * @param screen - `host` or `phone`.
 */
export const installClickLog = (screen: 'host' | 'phone'): void => {
  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const element = event.target.closest(CLICKABLE) ?? event.target;
      const body = {
        screen: `${screen}/${viewOf(element)}`,
        name: nameOf(element),
        role: element.getAttribute('role') ?? element.tagName.toLowerCase(),
      };
      fetch('/api/dev/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(() => undefined);
    },
    true,
  );
};
