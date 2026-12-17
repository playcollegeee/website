"use client";

import { useTransition } from "react";
import ConfirmButton from "../ConfirmButton";

// 需要確認的報帳動作（撤回、取消已付款）：按「確定」才送出
export default function ConfirmAction({
  action, id, label, message, confirmLabel,
}: {
  action: (fd: FormData) => Promise<void>;
  id: string;
  label: string;
  message: string;
  confirmLabel?: string;
}) {
  const [busy, start] = useTransition();
  return (
    <ConfirmButton
      label={busy ? "處理中…" : label}
      message={message}
      confirmLabel={confirmLabel}
      disabled={busy}
      onConfirm={() => {
        const fd = new FormData();
        fd.set("id", id);
        start(() => action(fd));
      }}
    />
  );
}
