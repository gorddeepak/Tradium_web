import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

export function PasswordField(props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pr-12" />
      <button type="button" onClick={() => setVisible(!visible)}
        aria-label={`${visible ? "Hide" : "Show"} ${props.id === "confirmPassword" ? "password confirmation" : "password"}`}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground">
        <Icon size={18} />
      </button>
    </div>
  );
}
