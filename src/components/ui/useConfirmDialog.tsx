import { useCallback, useRef, useState } from "react";
import { ConfirmDialog, ConfirmDialogProps } from "./ConfirmDialog";

type ConfirmOptions = Pick<ConfirmDialogProps, "title" | "subject" | "description" | "confirmLabel" | "cancelLabel" | "tone">;

/**
 * Thay cho window.confirm: `const [confirm, confirmDialog] = useConfirmDialog();`
 * rồi `if (!(await confirm({ title: "Xoá?" }))) return;` và render `{confirmDialog}`.
 */
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const close = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const dialog = (
    <ConfirmDialog
      open={Boolean(options)}
      title={options?.title ?? ""}
      subject={options?.subject}
      description={options?.description}
      confirmLabel={options?.confirmLabel}
      cancelLabel={options?.cancelLabel ?? "Huỷ"}
      tone={options?.tone ?? "danger"}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  );

  return [confirm, dialog] as const;
}
