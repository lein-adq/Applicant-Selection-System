"use client";

import { useState } from "react";
import { UserCheckIcon } from "lucide-react";
import type { Position } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function ConfirmSelectDialog({
  name,
  position,
  taken,
  disabled,
  onConfirm,
  size = "default",
}: {
  name: string | null;
  position: Position;
  taken: number;
  disabled?: boolean;
  onConfirm: () => void;
  size?: "default" | "sm";
}) {
  const [open, setOpen] = useState(false);
  const full = taken >= position.headcount;
  const left = position.headcount - taken;

  if (full) {
    return (
      <Tooltip>
        <TooltipTrigger render={<span />}>
          <Button size={size} disabled>
            <UserCheckIcon />
            Select
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          All {position.headcount} place{position.headcount === 1 ? " is" : "s are"} filled for {position.code}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size={size} disabled={disabled} />} onClick={(e) => e.stopPropagation()}>
        <UserCheckIcon />
        Select
      </DialogTrigger>
      <DialogContent onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Select {name ?? "this applicant"} for hiring?</DialogTitle>
          <DialogDescription>
            {position.code} needs {position.headcount} {position.headcount === 1 ? "person" : "people"}. After this,{" "}
            {left - 1 === 0 ? "no places are left" : `${left - 1} place${left - 1 === 1 ? " is" : "s are"} left`}.
            Selections are recorded in the audit log and teach the rule proposer what a good profile looks like.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            Select applicant
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
