import { notFound } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { supabaseConfig } from "@/lib/supabase";

export default function Demo() {
  if (supabaseConfig()) notFound();
  return <Workspace role="member" email="" initial={[]} demo />;
}
