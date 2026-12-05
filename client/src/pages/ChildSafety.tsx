import LegalPage from "@/components/LegalPage";
import {
  CHILD_SAFETY_TITLE, CHILD_SAFETY_UPDATED, CHILD_SAFETY_INTRO,
  CHILD_SAFETY_SECTIONS, CHILD_SAFETY_CONTACT,
} from "@shared/childSafety";

export default function ChildSafetyPage() {
  return (
    <LegalPage title={CHILD_SAFETY_TITLE} lastUpdated={CHILD_SAFETY_UPDATED}>
      <p>{CHILD_SAFETY_INTRO}</p>
      <div className="flex flex-wrap gap-4 rounded-lg border border-border p-4">
        <a href="/contact-support?topic=child-safety" className="text-[var(--its-red)] underline">Report a child-safety concern in-app</a>
        <a href={`mailto:${CHILD_SAFETY_CONTACT}?subject=FacingFace%20child-safety%20concern`} className="text-[var(--its-red)] underline">Email the child-safety contact</a>
      </div>
      {CHILD_SAFETY_SECTIONS.map(section => (
        <section key={section.id} id={section.id} className="space-y-3">
          <h2 className="text-lg font-bold">{section.title}</h2>
          {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          {section.bullets.length > 0 && <ul className="list-disc pl-5 space-y-2">{section.bullets.map(item => <li key={item}>{item}</li>)}</ul>}
        </section>
      ))}
      <p><a href="/terms" className="text-[var(--its-red)] underline">Terms of Service</a> · <a href="/privacy" className="text-[var(--its-red)] underline">Privacy Policy</a></p>
    </LegalPage>
  );
}
