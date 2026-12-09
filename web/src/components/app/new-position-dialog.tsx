"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { useCreatePosition } from "@/lib/queries";
import { useNow } from "@/lib/use-hydrated";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function NewPositionDialog() {
  const router = useRouter();
  const create = useCreatePosition();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [headcount, setHeadcount] = useState(1);

  const areaValid = /^[A-Za-z]{2,5}$/.test(area.trim());
  const valid = areaValid && title.trim() && description.trim() && headcount >= 1;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    create.mutate(
      { area, title, description, headcount },
      {
        onSuccess: (p) => {
          setOpen(false);
          setArea("");
          setTitle("");
          setDescription("");
          setHeadcount(1);
          router.push(`/positions/${p.id}`);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon />
        New position
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New position</DialogTitle>
            <DialogDescription>
              The system assigns the code. Applicants put it in their email subject, so share it once it is created.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[7rem_1fr] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="area">Area</Label>
              <Input
                id="area"
                value={area}
                maxLength={5}
                placeholder="ENG"
                className="font-mono uppercase"
                onChange={(e) => setArea(e.target.value.replace(/[^A-Za-z]/g, ""))}
                aria-invalid={area.length > 0 && !areaValid}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="title">Title</Label>
              <Input id="title" value={title} placeholder="Senior Backend Engineer" onChange={(e) => setTitle(e.target.value)} />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Code preview:{" "}
            <span className="font-mono">
              {areaValid ? area.toUpperCase() : "AREA"}-{now == null ? "YYYY" : new Date(now).getUTCFullYear()}-###
            </span>
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              rows={5}
              value={description}
              placeholder="What the role does and what a strong applicant looks like. The evaluators score against this text."
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="headcount">People needed</Label>
            <Input
              id="headcount"
              type="number"
              min={1}
              className="w-28"
              value={headcount}
              onChange={(e) => setHeadcount(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Starts with the default threshold (70) and weights (Résumé 30%, Technical 50%, Psychometric 20%). You can
            change them in the position&apos;s settings.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || create.isPending}>
              {create.isPending ? "Creating…" : "Create position"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
