// Dev only (`app.ts` loads it under `import.meta.env.DEV`, so a build has none of it): every click goes to the dev
// server, which writes it to `dev-logs/dev.log` next to the requests. With it an agent can replay what was clicked.

const NAME_MAX = 80;
/** The parts a person clicks on purpose. A click elsewhere names the element itself. */
const CLICKABLE = 'button, a, input, select, textarea, label, summary, [role], [data-testid]';

const nameOf = (element: Element): string =>
  (
    element.getAttribute('aria-label') ||
    element.textContent?.replace(/\s+/g, ' ').trim() ||
    element.getAttribute('data-testid') ||
    ''
  ).slice(0, NAME_MAX);

const viewOf = (element: Element): string => {
  let outer = '';

  for (let node: Element | null = element; node; node = node.parentElement) {
    outer = node.getAttribute('data-testid') ?? outer;
  }

  const dialog = element.closest('dialog, [role="dialog"], [role="alertdialog"]');
  const dialogName = dialog && (dialog.getAttribute('aria-label') || dialog.getAttribute('data-testid') || 'dialog');

  return [outer, dialogName].filter(Boolean).join(' > ');
};

/** Capture phase, so a click that a handler stops is still seen. */
export const installClickLog = (screen: 'host' | 'phone'): void => {
  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) {
        return;
      }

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
