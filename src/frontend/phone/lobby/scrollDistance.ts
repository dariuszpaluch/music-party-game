/** How far to scroll, in px, to bring the element between `top` and `bottom` of the screen. 0 when it is there already. */
export const scrollDistance = (element: Element, { top, bottom }: { top: number; bottom: number }): number => {
  const box = element.getBoundingClientRect();
  const below = box.bottom - bottom;

  return below > 0 ? below : Math.min(0, box.top - top);
};
