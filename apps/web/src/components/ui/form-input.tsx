import type { InputHTMLAttributes } from 'react';
import { useId } from 'react';
import { Field, FieldLabel, FieldError } from './field';
import { Input } from './input';

export function FormInput({
  label,
  error,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  const generated = useId();
  const control = id ?? generated;
  return (
    <Field className="gap-2" data-invalid={!!error}>
      {label && <FieldLabel htmlFor={control}>{label}</FieldLabel>}
      <Input
        id={control}
        aria-invalid={!!error}
        aria-describedby={error ? control + '-error' : undefined}
        {...props}
      />
      {error && <FieldError id={control + '-error'}>{error}</FieldError>}
    </Field>
  );
}
