/** Maps Firebase/Firestore/accounting errors to user-facing messages. */

import { FirebaseError } from "firebase/app";
import { AccountingError } from "@/domain/accounting";
import { MoneyError } from "@/domain/money";

export interface AppErrorInfo {
  title: string;
  message: string;
  retryable: boolean;
}

const ACCOUNTING_MESSAGES: Record<string, string> = {
  INVALID_AMOUNT: "The amount must be a whole number of paise greater than zero.",
  AMOUNT_TOO_LARGE: "This amount exceeds the supported maximum.",
  MISSING_ACCOUNT: "Please choose the account for this transaction.",
  SAME_ACCOUNT_TRANSFER: "Source and destination accounts must be different.",
  TAX_EXCEEDS_AMOUNT: "Tax cannot be larger than the total expense.",
  INSUFFICIENT_FUNDS: "The source account does not have enough balance.",
  NEGATIVE_BALANCE: "This operation would make an account balance negative.",
  CANNOT_REVERSE: "Only posted transactions can be reversed.",
  INVALID_DATE: "Please provide a valid calendar date.",
};

export function describeError(error: unknown): AppErrorInfo {
  if (error instanceof AccountingError) {
    return {
      title: "Transaction rejected",
      message: ACCOUNTING_MESSAGES[error.code] ?? error.message,
      retryable: false,
    };
  }
  if (error instanceof MoneyError) {
    return { title: "Invalid amount", message: error.message, retryable: false };
  }
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return {
          title: "Not permitted",
          message:
            "Your workspace role does not allow this action, or this entry was already recorded. " +
            "If you just submitted this form, the operation may have already succeeded.",
          retryable: false,
        };
      case "unavailable":
        return {
          title: "Network problem",
          message: "Could not reach the database. Check your connection and try again.",
          retryable: true,
        };
      case "failed-precondition":
        return {
          title: "Setup needed",
          message:
            "The database or a required index is not ready. An owner may need to complete setup (see MANUAL_SETUP_REQUIRED.md).",
          retryable: false,
        };
      case "unauthenticated":
        return {
          title: "Signed out",
          message: "Your session has expired. Please sign in again.",
          retryable: true,
        };
      case "popup-blocked":
        return { title: "Sign-in blocked", message: "The browser blocked the sign-in window. Retrying with a full-page sign-in.", retryable: true };
      case "auth/unauthorized-domain":
        return {
          title: "Domain not authorized",
          message:
            "This preview domain is not in Firebase Auth → Settings → Authorized domains. An owner must add it (see MANUAL_SETUP_REQUIRED.md).",
          retryable: false,
        };
      default:
        if (error.code.startsWith("auth/")) {
          return { title: "Sign-in problem", message: error.message, retryable: false };
        }
        return { title: "Something went wrong", message: error.message, retryable: true };
    }
  }
  return {
    title: "Unexpected error",
    message: error instanceof Error ? error.message : "An unknown error occurred.",
    retryable: true,
  };
}
