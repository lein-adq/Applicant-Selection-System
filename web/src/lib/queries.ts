"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { ApplicantFilter, NewPosition, PositionSettings, RuleStatus } from "@/lib/api/types";

export const keys = {
  me: ["me"] as const,
  users: ["users"] as const,
  positions: ["positions"] as const,
  position: (id: string) => ["positions", id] as const,
  ranking: (id: string) => ["ranking", id] as const,
  applicants: (f: ApplicantFilter = {}) => ["applicants", f] as const,
  applicant: (id: string) => ["applicant", id] as const,
  rules: (s?: RuleStatus) => ["rules", s ?? "all"] as const,
  audit: ["audit"] as const,
};

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: () => api.me(), staleTime: Infinity });
export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => api.users(), staleTime: 60_000 });
export const usePositions = () => useQuery({ queryKey: keys.positions, queryFn: () => api.positions() });
export const usePosition = (id: string) =>
  useQuery({ queryKey: keys.position(id), queryFn: () => api.position(id), enabled: !!id });
export const useRanking = (id: string) => useQuery({ queryKey: keys.ranking(id), queryFn: () => api.ranking(id) });
export const useApplicants = (f: ApplicantFilter = {}) =>
  useQuery({ queryKey: keys.applicants(f), queryFn: () => api.applicants(f) });
export const useApplicant = (id: string) =>
  useQuery({ queryKey: keys.applicant(id), queryFn: () => api.applicant(id) });
export const useRules = (s?: RuleStatus) => useQuery({ queryKey: keys.rules(s), queryFn: () => api.rules(s) });
export const useAudit = () => useQuery({ queryKey: keys.audit, queryFn: () => api.audit(200) });

const errorToast = (e: Error) => toast.error(e.message);

/** Every write changes what lists, rankings and the audit log show, so refresh broadly. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "users" });
}

export function useCreatePosition() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: NewPosition) => api.createPosition(input),
    onSuccess: (p) => {
      toast.success(`Created ${p.code}`);
      invalidate();
    },
    onError: errorToast,
  });
}

export function useUpdateSettings(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (s: PositionSettings) => api.updatePositionSettings(id, s),
    onSuccess: () => {
      toast.success("Settings saved");
      invalidate();
    },
    onError: errorToast,
  });
}

export function useSelectApplicant() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (id: string) => api.selectApplicant(id),
    onSuccess: () => {
      toast.success("Applicant selected for hiring");
      invalidate();
    },
    onError: errorToast,
  });
}

export function useRuleActions() {
  const invalidate = useInvalidateAll();
  const opts = { onSuccess: () => invalidate(), onError: errorToast };
  return {
    approve: useMutation({ mutationFn: (id: string) => api.approveRule(id), ...opts }),
    reject: useMutation({ mutationFn: (id: string) => api.rejectRule(id), ...opts }),
    edit: useMutation({ mutationFn: (v: { id: string; text: string }) => api.editRule(v.id, v.text), ...opts }),
  };
}
