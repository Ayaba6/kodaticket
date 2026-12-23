/** Le car roule de nuit : sert d'attente et d'écran vide. */
export default function Road({ moving = true }: { moving?: boolean }) {
  return (
    <div className={`road ${moving ? "moving" : ""}`} aria-hidden="true">
      <img className="land" src="/images/nuit.svg" alt="" /><i className="lane" /><img className="coach" src="/images/bus.svg" alt="" />
    </div>
  );
}
