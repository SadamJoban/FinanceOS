/**
 * Default category seed — display labels only (internal semantics live in
 * transaction types/roles). Seeded atomically with workspace creation;
 * fully customizable and archivable afterwards.
 */

export interface CategorySeed {
  name: string;
  kind: "income" | "expense" | "both";
}

export const DEFAULT_CATEGORY_SEED: readonly CategorySeed[] = [
  { name: "Salary", kind: "income" },
  { name: "Business Income", kind: "income" },
  { name: "Interest Received", kind: "income" },
  { name: "Other Income", kind: "income" },
  { name: "Food & Groceries", kind: "expense" },
  { name: "Rent & Housing", kind: "expense" },
  { name: "Transport & Fuel", kind: "expense" },
  { name: "Utilities & Bills", kind: "expense" },
  { name: "Mobile & Internet", kind: "expense" },
  { name: "Shopping", kind: "expense" },
  { name: "Health & Medical", kind: "expense" },
  { name: "Education", kind: "expense" },
  { name: "Travel", kind: "expense" },
  { name: "Entertainment", kind: "expense" },
  { name: "EMI & Loan Interest", kind: "expense" },
  { name: "Fees & Charges", kind: "expense" },
  { name: "Taxes", kind: "expense" },
  { name: "Other Expense", kind: "expense" },
];
