"use client";
import { useState } from "react";
import { Icon } from "@/app/icons";

/** Champ de mot de passe, avec un bouton pour vérifier ce qu'on a tapé. */
export default function Secret({ label, ...input }: { label: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="secret">
      <label>{label}<input {...input} type={shown ? "text" : "password"} required autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
      <button type="button" aria-pressed={shown} aria-label={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setShown(!shown)}><Icon name={shown ? "eyeOff" : "eye"} /></button>
    </div>
  );
}
