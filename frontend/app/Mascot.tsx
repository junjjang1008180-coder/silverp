export function Speech({ text }: { text?: string }) {
  return text ? <span className="rodiSpeech" aria-hidden="true">{text}</span> : null;
}

export function Mascot({
  pose,
}: {
  pose: "welcome" | "look" | "walk" | "worried" | "arrived" | "ready";
}) {
  return <span aria-hidden="true" className={`ongilMascot ${pose}`} />;
}
