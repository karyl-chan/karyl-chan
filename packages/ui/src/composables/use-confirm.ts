import { createApp, createVNode, getCurrentInstance, h, ref, render, type AppContext } from "vue";
import AppConfirmDialog from "../components/AppConfirmDialog.vue";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  cancelLabel?: string;
  /** Accessible name of the dialog's close button. */
  closeLabel?: string;
}

let sequence = 0;

/**
 * A yes/no question as a promise: `await confirm({ … })` is true when the confirming button was pressed, false
 * when the dialog was cancelled, closed or dismissed.
 *
 * Each call mounts its own AppConfirmDialog (a native modal `<dialog>`, in the top layer) and removes it once it
 * has left, so there is no host component to place and no state shared between calls: a second copy of this
 * module, as a dev server's dependency prebundling can make, works the same. Two questions at once stack, the
 * later one on top, and each settles on its own.
 *
 * Call `useConfirm()` in a component's setup, so the dialog renders in that component's app (its provides,
 * components and config). Called elsewhere it renders in an app of its own.
 */
export function useConfirm() {
  const caller = getCurrentInstance()?.appContext ?? null;

  function confirm(opts: ConfirmOptions): Promise<boolean> {
    if (typeof document === "undefined") return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const key = `karyl-confirm-${++sequence}`;
      const visible = ref(true);
      const host = document.createElement("div");
      let settled = false;

      function settle(confirmed: boolean) {
        if (settled) return;
        settled = true;
        resolve(confirmed);
        const dialog = document.querySelector<HTMLDialogElement>(`dialog[data-karyl-confirm="${key}"]`);
        visible.value = false;
        void dispose(dialog);
      }

      /* The dialog closes on the next tick and then plays its exit; unmount once both are done. */
      async function dispose(dialog: HTMLDialogElement | null) {
        if (dialog?.open) await new Promise((done) => dialog.addEventListener("close", done, { once: true }));
        const leaving = dialog?.getAnimations?.() ?? [];
        await Promise.allSettled(leaving.map((animation) => animation.finished));
        render(null, host);
      }

      const vnode = createVNode({
        name: "KarylConfirm",
        render: () => h(AppConfirmDialog, {
          visible: visible.value,
          title: opts.title,
          message: opts.message,
          confirmLabel: opts.confirmLabel ?? "OK",
          confirmVariant: opts.confirmVariant ?? "primary",
          cancelLabel: opts.cancelLabel,
          closeLabel: opts.closeLabel,
          "data-karyl-confirm": key,
          onConfirm: () => settle(true),
          onClose: () => settle(false)
        })
      });
      vnode.appContext = contextFor(caller, key);
      render(vnode, host);
    });
  }

  return { confirm };
}

/*
 * The caller's app context with an id prefix of the dialog's own: a tree rendered on its own root counts its
 * useId()s from zero again, and without the prefix the dialog's ids would repeat the app's.
 */
function contextFor(caller: AppContext | null, prefix: string): AppContext {
  const base = caller ?? createApp({})._context;
  return { ...base, config: Object.assign(Object.create(base.config), { idPrefix: prefix }) };
}
