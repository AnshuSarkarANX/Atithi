import { useLayoutEffect, type RefObject } from "react";

export function useAnchoredDialog(
  open: boolean,
  dialogRef: RefObject<HTMLDialogElement | null>,
  triggerRef: RefObject<HTMLButtonElement | null>,
  preferAbove: boolean,
  maxWidth: number,
  align: "start" | "end" = "end",
  minSpace = 100,
  centerOnMobile = false,
) {
  useLayoutEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current!;
    const trigger = triggerRef.current!;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;

    function position() {
      const bounds = trigger.getBoundingClientRect();
      const width = Math.min(maxWidth, window.innerWidth - 24);
      const above = bounds.top - 12;
      const below = window.innerHeight - bounds.bottom - 12;
      const opensAbove = preferAbove ? above >= Math.min(320, below) : above > below;
      const available = opensAbove ? above : below;
      const centered = available < minSpace || (centerOnMobile && window.matchMedia("(max-width: 43.99rem)").matches);
      dialog.style.width = width + "px";
      dialog.style.left = Math.max(12, Math.min(
        align === "start" ? bounds.left : bounds.right - width,
        window.innerWidth - width - 12,
      )) + "px";
      dialog.style.maxHeight = (centered ? window.innerHeight - 24 : Math.max(100, available)) + "px";
      dialog.style.top = centered
        ? Math.max(12, (window.innerHeight - dialog.offsetHeight) / 2) + "px"
        : opensAbove ? Math.max(12, bounds.top - dialog.offsetHeight - 8) + "px" : bounds.bottom + 8 + "px";
    }

    position();
    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    window.addEventListener("resize", position);
    document.body.style.overflow = "hidden";
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open, dialogRef, triggerRef, preferAbove, maxWidth, align, minSpace, centerOnMobile]);
}
