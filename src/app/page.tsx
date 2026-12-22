import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">GST Assistant</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Upload invoices, get your GST summary. AI reads each invoice, code checks the numbers, and you approve
        what goes into your books.
      </p>
      <div className="flex gap-3">
        <Link href="/sign-up" className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          Create an account
        </Link>
        <Link
          href="/sign-in"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Sign in
        </Link>
      </div>
      <p className="text-sm text-zinc-500">
        The GST summary is a bookkeeping estimate, not a tax filing. Confirm figures with your accountant.
      </p>
    </main>
  );
}
