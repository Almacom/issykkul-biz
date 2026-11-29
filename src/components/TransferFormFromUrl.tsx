"use client";
import { useSearchParams } from "next/navigation";
import { TransferRequestForm } from "./TransferRequestForm";

/** Popular route links pass ?from=&to= to prefill the form; the page itself stays static. */
export function TransferFormFromUrl() {
  const sp = useSearchParams();
  return <TransferRequestForm key={`${sp.get("from")}|${sp.get("to")}`} initialFrom={sp.get("from") ?? ""} initialTo={sp.get("to") ?? ""} />;
}
