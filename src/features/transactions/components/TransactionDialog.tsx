import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Modal } from "@/components/common/Modal";
import { Input, Select, TextArea } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import { postTransaction } from "@/repositories/transaction.repo";
import { parseAmountToMinor } from "@/domain/money";
import { newId, toLocalDateString } from "@/domain/id";
import { useAuth } from "@/app/providers/AuthProvider";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { describeError } from "@/services/errors";
import { CASH_KINDS, LIABILITY_KINDS } from "@/lib/labels";
import type { FinancialAccount } from "@/types";
import type { CategoryRecord } from "@/repositories/category.repo";

export type DialogKind = "expense" | "income" | "transfer" | "refund";

const amountSchema = z
  .string()
  .min(1, "Amount is required")
  .refine((v) => {
    try {
      return parseAmountToMinor(v) > 0;
    } catch {
      return false;
    }
  }, "Enter a valid positive amount");

const schema = z.object({
  amount: amountSchema,
  accountId: z.string().min(1, "Choose an account"),
  toAccountId: z.string().optional(),
  categoryId: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date"),
  note: z.string().max(1000, "Note is too long").optional(),
  fee: z.string().optional(),
});

interface TransactionDialogProps {
  open: boolean;
  onClose: () => void;
  kind: DialogKind;
  accounts: FinancialAccount[];
  categories: CategoryRecord[];
}

/** Posts income / expense / transfer / refund via the atomic repository. */
export function TransactionDialog({ open, onClose, kind, accounts, categories }: TransactionDialogProps) {
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  // Cash accounts for income/expense; for transfers any two distinct accounts.
  const eligible = useMemo(() => {
    const active = accounts.filter((a) => !a.archived);
    if (kind === "refund") return active;
    return active.filter((a) => CASH_KINDS.includes(a.kind) || (kind === "transfer" && LIABILITY_KINDS.includes(a.kind)));
  }, [accounts, kind]);

  const categoryOptions = useMemo(
    () =>
      categories.filter(
        (c) => !c.archived && (c.kind === "both" || (kind === "income" ? c.kind === "income" : c.kind === "expense")),
      ),
    [categories, kind],
  );

  // Stable idempotency key per dialog intent: regenerated after success/close.
  const [idempotencyKey, setIdempotencyKey] = useState(() => newId("idem"));

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: "",
      accountId: "",
      toAccountId: "",
      categoryId: "",
      date: toLocalDateString(),
      note: "",
      fee: "",
    },
  });

  function closeAndReset() {
    reset();
    setServerError(null);
    setIdempotencyKey(newId("idem"));
    onClose();
  }

  async function onSubmit(values: z.infer<typeof schema>) {
    if (!user || !activeWorkspace) return;
    setServerError(null);
    try {
      const amountMinor = parseAmountToMinor(values.amount);
      let input;
      if (kind === "income") {
        input = {
          type: "income" as const,
          accountId: values.accountId,
          amountMinor,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      } else if (kind === "expense") {
        input = {
          type: "expense" as const,
          accountId: values.accountId,
          amountMinor,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      } else if (kind === "transfer") {
        const feeMinor = values.fee ? parseAmountToMinor(values.fee) : 0;
        input = {
          type: "transfer" as const,
          fromAccountId: values.accountId,
          toAccountId: values.toAccountId ?? "",
          amountMinor,
          feeMinor,
          date: values.date,
          note: values.note || undefined,
        };
      } else {
        input = {
          type: "refund" as const,
          accountId: values.accountId,
          amountMinor,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      }
      await postTransaction({
        workspaceId: activeWorkspace.id,
        input,
        actor: { uid: user.uid, displayName: user.displayName ?? "Member" },
        currency: activeWorkspace.currency,
        idempotencyKey,
      });
      toast.success(kind === "transfer" ? "Transfer posted" : kind === "refund" ? "Refund recorded" : kind === "income" ? "Income recorded" : "Expense recorded");
      closeAndReset();
    } catch (error) {
      const info = describeError(error);
      setServerError(`${info.title}: ${info.message}`);
      // Network failures are retryable — keep the same idempotency key.
      setIdempotencyKey((current) => (info.retryable ? current : newId("idem")));
    }
  }

  const toAccountId = watch("toAccountId");
  const accountId = watch("accountId");

  const titles: Record<DialogKind, string> = {
    expense: "Record expense",
    income: "Record income",
    transfer: "Transfer between accounts",
    refund: "Record refund",
  };

  return (
    <Modal open={open} onClose={closeAndReset} title={titles[kind]} description="Posted entries are immutable — corrections use reversals.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Amount"
            inputMode="decimal"
            placeholder="0.00"
            suffix={activeWorkspace?.currency ?? "INR"}
            error={errors.amount?.message}
            {...register("amount")}
          />
          <Input label="Date" type="date" error={errors.date?.message} {...register("date")} />
        </div>

        <Select label={kind === "transfer" ? "From account" : kind === "refund" ? "Refund into account" : kind === "income" ? "Deposit into account" : "Pay from account"} error={errors.accountId?.message} {...register("accountId")}>
          <option value="">Select account…</option>
          {eligible.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>

        {kind === "transfer" && (
          <>
            <Select label="To account" error={errors.toAccountId?.message} {...register("toAccountId")}>
              <option value="">Select account…</option>
              {accounts
                .filter((a) => !a.archived && a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
            <Input
              label="Fee / charges (optional)"
              inputMode="decimal"
              placeholder="0.00"
              suffix={activeWorkspace?.currency ?? "INR"}
              hint="Fees are recorded as an expense; the transfer itself is not income or expense."
              error={errors.fee?.message}
              {...register("fee")}
            />
          </>
        )}

        {(kind === "expense" || kind === "income" || kind === "refund") && (
          <Select label="Category (optional)" error={errors.categoryId?.message} {...register("categoryId")}>
            <option value="">No category</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}

        <TextArea label="Note (optional)" rows={2} error={errors.note?.message} {...register("note")} />

        {serverError && (
          <p role="alert" className="rounded-sm border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {serverError}
          </p>
        )}
        {kind === "transfer" && toAccountId && toAccountId === accountId && (
          <p className="text-xs text-warning">Destination must differ from the source account.</p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={closeAndReset}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Post {kind}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
