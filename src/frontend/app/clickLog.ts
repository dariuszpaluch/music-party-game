const NAME_MAX = 80;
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
