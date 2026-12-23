import Link from "next/link";
import Road from "@/app/Road";

/** Entrée de l'espace pro : la route de nuit d'un côté, le formulaire de l'autre. */
export default function Gate({ children }: { children: React.ReactNode }) {
  return (
    <div className="gate">
      <div className="scene">
        <Link href="/" className="brand"><img src="/images/logo.svg" alt="" width={42} height={44} />Kodaticket</Link>
        <p>Votre ticket de car, sans faire la queue.</p>
        <Road />
      </div>
      <div className="entry"><div>{children}</div></div>
    </div>
  );
}
