import { InputHTMLAttributes, SelectHTMLAttributes, forwardRef } from "react";
import clsx from "clsx";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ label, error, hint, className, id, ...props }, ref) => {
  const inputId = id ?? props.name;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink-700 mb-1.5">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={clsx(
          "w-full rounded-lg border px-3.5 py-2.5 text-sm text-ink-900 placeholder:text-ink-300",
          "transition-colors bg-white",
          error ? "border-danger-500 focus:ring-2 focus:ring-danger-100" : "border-ink-200 focus:border-accent-500 focus:ring-2 focus:ring-accent-100",
          "focus:outline-none",
          className
        )}
        {...props}
      />
      {hint && !error && <p className="mt-1.5 text-xs text-ink-400">{hint}</p>}
      {error && <p className="mt-1.5 text-xs text-danger-600">{error}</p>}
    </div>
  );
});
Input.displayName = "Input";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ label, error, className, id, children, ...props }, ref) => {
  const selectId = id ?? props.name;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-ink-700 mb-1.5">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={clsx(
          "w-full rounded-lg border px-3.5 py-2.5 text-sm text-ink-900 bg-white",
          "transition-colors focus:outline-none",
          error ? "border-danger-500 focus:ring-2 focus:ring-danger-100" : "border-ink-200 focus:border-accent-500 focus:ring-2 focus:ring-accent-100",
          className
        )}
        {...props}
      >
        {children}
      </select>
      {error && <p className="mt-1.5 text-xs text-danger-600">{error}</p>}
    </div>
  );
});
Select.displayName = "Select";
