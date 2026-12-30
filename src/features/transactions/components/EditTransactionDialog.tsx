import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Modal } from "@/components/common/Modal";
import { Input, Select, TextArea } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/Toast";
import { updateTransaction } from "@/repositories/transaction.repo";
import { parseAmountToMinor, minorToMajorString } from "@/domain/money";
import { buildTransaction } from "@/domain/accounting";
import { useAuth } from "@/app/providers/AuthProvider";
import { useWorkspace } from "@/app/providers/WorkspaceProvider";
import { describeError } from "@/services/errors";
import type { FinancialAccount, LedgerTransaction } from "@/types";
import type { CategoryRecord } from "@/repositories/category.repo";

const schema = z.object({
  amount: z
    .string()
    .min(1, "Amount is required")
    .refine((v) => {
      try {
        return parseAmountToMinor(v) > 0;
      } catch {
        return false;
      }
    }, "Enter a valid positive amount"),
  accountId: z.string().min(1, "Choose an account"),
  toAccountId: z.string().optional(),
  categoryId: z.string().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date"),
  note: z.string().max(1000, "Note is too long").optional(),
  fee: z.string().optional(),
});

const EDITABLE_TYPES = new Set(["income", "expense", "transfer", "refund"]);

/** Edit dialog for the four core transaction types (type itself stays fixed). */
export function EditTransactionDialog({
  tx,
  accounts,
  categories,
  onClose,
}: {
  tx: LedgerTransaction;
  accounts: FinancialAccount[];
  categories: CategoryRecord[];
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const sourceLine =
    tx.type === "transfer"
      ? (tx.lines.find((l) => l.effect === -1 && l.role === "transfer") ?? tx.lines[0])
      : tx.lines[0];
  const targetLine = tx.type === "transfer" ? tx.lines.find((l) => l.effect === 1 && l.role === "transfer") : undefined;
  const amountMinor =
    tx.type === "transfer"
      ? tx.classification.transferVolumeMinor
      : tx.type === "income"
        ? tx.classification.incomeMinor
        : tx.type === "expense"
          ? tx.classification.expenseMinor
          : tx.classification.refundMinor;
  const feeMinor = tx.type === "transfer" ? tx.classification.feeMinor : 0;

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: minorToMajorString(amountMinor, tx.currency),
      accountId: sourceLine?.accountId ?? "",
      toAccountId: targetLine?.accountId ?? "",
      categoryId: tx.categoryId ?? "",
      date: tx.date,
      note: tx.note ?? "",
      fee: feeMinor > 0 ? minorToMajorString(feeMinor, tx.currency) : "",
    },
  });

  const accountIdValue = watch("accountId");

  async function onSubmit(values: z.infer<typeof schema>) {
    if (!user || !activeWorkspace) return;
    setServerError(null);
    try {
      const newAmount = parseAmountToMinor(values.amount);
      let input;
      if (tx.type === "income") {
        input = {
          type: "income" as const,
          accountId: values.accountId,
          amountMinor: newAmount,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      } else if (tx.type === "expense") {
        input = {
          type: "expense" as const,
          accountId: values.accountId,
          amountMinor: newAmount,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      } else if (tx.type === "transfer") {
        input = {
          type: "transfer" as const,
          fromAccountId: values.accountId,
          toAccountId: values.toAccountId ?? "",
          amountMinor: newAmount,
          feeMinor: values.fee ? parseAmountToMinor(values.fee) : 0,
          date: values.date,
          note: values.note || undefined,
        };
      } else {
        input = {
          type: "refund" as const,
          accountId: values.accountId,
          amountMinor: newAmount,
          date: values.date,
          note: values.note || undefined,
          categoryId: values.categoryId || undefined,
        };
      }
      // Validate locally before any network call.
      buildTransaction(input);
      await updateTransaction({
        workspaceId: activeWorkspace.id,
        transactionId: tx.id,
        input,
        actor: { uid: user.uid, displayName: user.displayName ?? "Member" },
        currency: activeWorkspace.currency,
      });
      toast.success("Transaction updated");
      onClose();
    } catch (error) {
      const info = describeError(error);
      setServerError(`${info.title}: ${info.message}`);
    }
  }

  if (!EDITABLE_TYPES.has(tx.type)) {
    return (
      <Modal open onClose={onClose} title="Edit transaction">
        <p className="text-sm text-text-secondary">
          This entry type is managed by a specialized module and cannot be edited here.
        </p>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </Modal>
    );
  }

  const activeAccounts = accounts.filter((a) => !a.archived);
  const isEditableType = EDITABLE_TYPES.has(tx.type);

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit transaction"
      description="The entry type stays fixed; every value can change. The edit is audited."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Amount"
            inputMode="decimal"
            suffix={activeWorkspace?.currency ?? "INR"}
            error={errors.amount?.message}
            {...register("amount")}
          />
          <Input label="Date" type="date" error={errors.date?.message} {...register("date")} />
        </div>

        <Select
          label={tx.type === "transfer" ? "From account" : "Account"}
          error={errors.accountId?.message}
          {...register("accountId")}
        >
          {(isEditableType ? activeAccounts : []).map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>

        {tx.type === "transfer" && (
          <>
            <Select label="To account" error={errors.toAccountId?.message} {...register("toAccountId")}>
              {activeAccounts
                .filter((a) => a.id !== accountIdValue)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
            <Input
              label="Fee / charges"
              inputMode="decimal"
              suffix={activeWorkspace?.currency ?? "INR"}
              error={errors.fee?.message}
              {...register("fee")}
            />
          </>
        )}

        {(tx.type === "expense" || tx.type === "income" || tx.type === "refund") && (
          <Select label="Category" error={errors.categoryId?.message} {...register("categoryId")}>
            <option value="">No category</option>
            {categories
              .filter((c) => !c.archived && (c.kind === "both" || (tx.type === "income" ? c.kind === "income" : c.kind === "expense")))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}

        <TextArea label="Note" rows={2} error={errors.note?.message} {...register("note")} />

        {serverError && (
          <p role="alert" className="rounded-sm border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {serverError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
