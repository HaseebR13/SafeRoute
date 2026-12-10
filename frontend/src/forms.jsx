import React, { useId } from 'react';
import { Formik, useField } from 'formik';
import * as yup from 'yup';

export { yup };

export function choice(options, message) {
  return yup.string().required(message).oneOf(options, message);
}
export function wholeNumber(min, max, message) {
  return yup
    .number()
    .typeError(message)
    .integer(message)
    .min(min, message)
    .max(max, message)
    .required(message);
}
export const freeBeds = wholeNumber(0, 1000, 'Enter a whole number from 0 to 1000.');

export function ValidatedForm({ initialValues, schema, onSubmit, className = 'stack', children }) {
  return (
    <Formik initialValues={initialValues} validationSchema={schema} onSubmit={onSubmit}>
      {(form) => (
        <form className={className} noValidate onSubmit={form.handleSubmit}>
          {typeof children === 'function' ? children(form) : children}
        </form>
      )}
    </Formik>
  );
}

// Render the existing native control so browser labels, keyboard interaction and autocomplete still work.
export function Control({ name, children }) {
  const [field, meta, helpers] = useField(name);
  const errorId = useId();
  const invalid = Boolean(meta.touched && meta.error);
  return (
    <>
      {children(
        {
          ...field,
          'aria-invalid': invalid || undefined,
          'aria-describedby': invalid ? errorId : undefined,
        },
        helpers,
      )}
      {invalid && (
        <small id={errorId} className="field-error" role="alert">
          {meta.error}
        </small>
      )}
    </>
  );
}
export function Input({ name, ...props }) {
  return <Control name={name}>{(field) => <input {...props} {...field} />}</Control>;
}
export function Select({ name, children, ...props }) {
  return (
    <Control name={name}>
      {(field) => (
        <select {...props} {...field}>
          {children}
        </select>
      )}
    </Control>
  );
}
