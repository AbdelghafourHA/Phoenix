"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  loading?: boolean;
  // For dangerous actions: the user must type this word before confirming
  confirmWord?: string;
  onConfirm: () => void;
}

export default function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText,
  cancelText,
  loading = false,
  confirmWord,
  onConfirm,
}: ConfirmDialogProps) {
  const tc = useTranslations("Dashboard.common");
  const [typed, setTyped] = useState("");

  // Every opening starts with an empty field
  useEffect(() => {
    if (!open) setTyped("");
  }, [open]);

  const canConfirm = !confirmWord || typed.trim() === confirmWord;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-3xl p-5 sm:max-w-md sm:p-6 [&_[data-slot=dialog-footer]]:-mx-5 [&_[data-slot=dialog-footer]]:-mb-5 [&_[data-slot=dialog-footer]]:rounded-b-3xl [&_[data-slot=dialog-footer]]:p-5 sm:[&_[data-slot=dialog-footer]]:-mx-6 sm:[&_[data-slot=dialog-footer]]:-mb-6 sm:[&_[data-slot=dialog-footer]]:p-6">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {confirmWord && (
          <div className="space-y-2">
            <Label htmlFor="confirm-word">
              {tc("confirmWordPrompt", { word: confirmWord })}
            </Label>
            <Input
              id="confirm-word"
              value={typed}
              autoComplete="off"
              placeholder={confirmWord}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {cancelText ?? tc("cancel")}
          </Button>
          <Button
            variant="destructive"
            className="rounded-full"
            onClick={onConfirm}
            disabled={loading || !canConfirm}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmText ?? tc("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
