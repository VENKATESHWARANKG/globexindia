import { Field } from '@/components/ui';
import { formatMobile } from '@/lib/format';
import type { Customer, CustomerInput } from '@/lib/types';
import type { Errors, RuleName } from '@/lib/validate';

export type CompanyForm = Record<keyof CustomerInput, string>;
export const COMPANY_RULES = ['party_name', 'contact_person', 'city', 'email', 'tax_number'] as const satisfies readonly RuleName[];

export const companyForm = (c: Customer | null): CompanyForm => ({
  party_name: c?.party_name ?? '',
  contact_person: c?.contact_person ?? '',
  city: c?.city ?? '',
  email: c?.email ?? '',
  tax_number: c?.tax_number ?? '',
});

/** The typed form, cleaned up for saving. */
export const companyValues = (f: CompanyForm): CustomerInput => ({
  party_name: f.party_name.trim(),
  contact_person: f.contact_person.trim(),
  city: f.city.trim(),
  email: f.email.trim().toLowerCase(),
  tax_number: f.tax_number.trim().toUpperCase().replace(/\s/g, ''),
});

/** The company details fields, used on first sign-in and on the Account tab. */
export function CompanyFields({ mobile, value, onChange, errors }: {
  mobile: string; value: CompanyForm; onChange: (patch: Partial<CompanyForm>) => void; errors: Errors;
}) {
  return (
    <>
      <Field label="Mobile number" value={formatMobile(mobile)} editable={false} />
      <Field label="Company name" value={value.party_name} onChangeText={(party_name) => onChange({ party_name })} autoComplete="organization" maxLength={200} error={errors.party_name} />
      <Field label="Contact person" value={value.contact_person} onChangeText={(contact_person) => onChange({ contact_person })} autoComplete="name" maxLength={150} error={errors.contact_person} />
      <Field label="City" value={value.city} onChangeText={(city) => onChange({ city })} maxLength={100} error={errors.city} />
      <Field
        label="Email"
        optional
        value={value.email}
        onChangeText={(email) => onChange({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={150}
        error={errors.email}
      />
      <Field
        label="GSTIN"
        optional
        value={value.tax_number}
        onChangeText={(tax_number) => onChange({ tax_number })}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={15}
        placeholder="15 characters"
        error={errors.tax_number}
      />
    </>
  );
}
