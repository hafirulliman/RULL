import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState } from "react";
import { Field, type FieldProps } from "@/components/ui/Field";

export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, "type" | "trailing">>(
  function PasswordField(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <Field
        ref={ref}
        type={visible ? "text" : "password"}
        trailing={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="grid size-10 place-items-center rounded-lg text-muted hover:text-fg"
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
          </button>
        }
        {...props}
      />
    );
  },
);
