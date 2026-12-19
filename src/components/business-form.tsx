"use client";

import { useActionState } from "react";
import { saveBusiness } from "@/app/actions/business";
import type { BusinessFormState } from "@/lib/business-input";
import { Alert, Button, Field, Input } from "@/components/ui";

export function BusinessForm({
  initial,
  submitLabel,
}: {
  initial: { name: string; gstin: string; address: string };
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState<BusinessFormState, FormData>(saveBusiness, {});
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {errors.form && <Alert>{errors.form}</Alert>}
      {state.saved && <Alert kind="success">Business details saved.</Alert>}
      <Field label="Business name" htmlFor="name" error={errors.name}>
        <Input id="name" name="name" defaultValue={values.name} invalid={!!errors.name} required key={`n-${values.name}`} />
      </Field>
      <Field
        label="GSTIN"
        htmlFor="gstin"
        error={errors.gstin}
        hint="15 characters, e.g. 27AAPFU0939F1ZV. We check the format and check digit, not registration status."
      >
        <Input
          id="gstin"
          name="gstin"
          defaultValue={values.gstin}
          invalid={!!errors.gstin}
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          className="font-mono uppercase"
          required
          key={`g-${values.gstin}`}
        />
      </Field>
      <Field label="Address (optional)" htmlFor="address" error={errors.address}>
        <Input id="address" name="address" defaultValue={values.address} invalid={!!errors.address} key={`a-${values.address}`} />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
